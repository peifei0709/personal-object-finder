import cors from "cors";
import express from "express";
import { z } from "zod";
import { needsClarification, retrieveObjects } from "./retrieval.js";
import { ObjectStore } from "./store.js";
import { NotConnectedVisionAdapter, type VisionAdapter } from "./vision.js";
import { type GeminiGateway, UnconfiguredGeminiGateway } from "./gemini.js";
import { geminiTestPage } from "./geminiTestPage.js";
import type { DataStore } from "./dataStore.js";
import type { RegisteredObject } from "./types.js";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  category: z.string().trim().max(100).optional(),
  context: z.string().trim().max(200).optional(),
  referenceImageUri: z.string().trim().max(5_000_000).optional(),
  referenceImageUris: z.array(z.string().trim().min(1).max(5_000_000)).min(1).max(5).optional(),
});

const searchSchema = z.object({
  query: z.string().trim().min(1).max(300),
  limit: z.number().int().min(1).max(10).default(3),
});

const frameSchema = z.object({
  objectId: z.string().uuid(),
  imageUri: z.string().trim().min(1).max(5_000_000),
});

const guidanceSchema = z.object({
  objectId: z.string().uuid(),
  imageUri: z.string().trim().min(1).max(5_000_000),
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});

const geminiSchema = z.object({
  prompt: z.string().trim().min(1).max(1_000),
  imageBase64: z.string().trim().min(1).max(16_000_000),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
});

const authSchema = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8).max(128),
});

export function createApp(
  store: DataStore = new ObjectStore(),
  vision: VisionAdapter = new NotConnectedVisionAdapter(),
  gemini: GeminiGateway = new UnconfiguredGeminiGateway(),
  requireAuthentication = false,
) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "25mb" }));

  function objectSummary(object: RegisteredObject) {
    const {
      referenceImageUri: _legacyImage,
      referenceImageUris: images = [],
      ownerId: _ownerId,
      ...summary
    } = object;
    return { ...summary, referenceImageCount: images.length };
  }

  app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "object-finder-api" });
  });

  app.get("/gemini-test", (_request, response) => {
    response.type("html").send(geminiTestPage);
  });

  function bearerToken(request: express.Request): string | undefined {
    const [scheme, token] = request.header("authorization")?.split(" ") ?? [];
    return scheme?.toLowerCase() === "bearer" && token ? token : undefined;
  }

  async function authenticatedUser(request: express.Request) {
    const token = bearerToken(request);
    return token ? await store.userForSession(token) : undefined;
  }

  async function requireUser(request: express.Request, response: express.Response, next: express.NextFunction) {
    const user = await authenticatedUser(request);
    if (!requireAuthentication || user) {
      response.locals.user = user;
      next();
      return;
    }
    response.status(401).json({ error: "Authentication required" });
  }

  async function authResponse(user: { id: string; username: string; createdAt: string }) {
    return { user, token: await store.createSession(user.id) };
  }

  app.post("/auth/register", async (request, response) => {
    const parsed = authSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid username or password", details: parsed.error.flatten() });
      return;
    }
    const user = await store.registerUser(parsed.data.username, parsed.data.password);
    if (!user) {
      response.status(409).json({ error: "Username is already taken" });
      return;
    }
    response.status(201).json(await authResponse(user));
  });

  app.post("/auth/login", async (request, response) => {
    const parsed = authSchema.safeParse(request.body);
    const user = parsed.success
      ? await store.authenticateUser(parsed.data.username, parsed.data.password)
      : undefined;
    if (!user) {
      response.status(401).json({ error: "Invalid username or password" });
      return;
    }
    response.json(await authResponse(user));
  });

  app.get("/auth/me", async (request, response) => {
    const user = await authenticatedUser(request);
    if (!user) {
      response.status(401).json({ error: "Invalid or expired session" });
      return;
    }
    response.json({ user });
  });

  app.post("/auth/logout", async (request, response) => {
    const token = bearerToken(request);
    if (token) await store.deleteSession(token);
    response.status(204).end();
  });

  app.use(["/objects", "/objects/search", "/search/frame", "/search/guidance"], requireUser);

  async function handleGemini(
    request: express.Request,
    response: express.Response,
    generate: (input: z.infer<typeof geminiSchema>) => Promise<string>,
  ) {
    const parsed = geminiSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid Gemini request", details: parsed.error.flatten() });
      return;
    }
    try {
      response.json({ text: await generate(parsed.data) });
    } catch (error) {
      console.error("Gemini request failed", error);
      const unavailable = error instanceof Error && error.message.includes("not configured");
      response.status(unavailable ? 503 : 502).json({
        error: unavailable ? "Gemini service is not configured" : "Gemini request failed",
      });
    }
  }

  app.post("/api/gemini", (request, response) =>
    void handleGemini(request, response, (input) => gemini.generateBase(input)));

  app.post("/api/fine-tuned-gemini", (request, response) =>
    void handleGemini(request, response, (input) => gemini.generateTuned(input)));

  app.get("/objects", async (_request, response) => {
    const ownerId = response.locals.user?.id as string | undefined;
    response.json({ objects: (await store.list(ownerId)).map(objectSummary) });
  });

  app.post("/objects", async (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid registration", details: parsed.error.flatten() });
      return;
    }
    const ownerId = response.locals.user?.id as string | undefined;
    response.status(201).json({ object: objectSummary(await store.create(parsed.data, ownerId)) });
  });

  app.post("/objects/search", async (request, response) => {
    const parsed = searchSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid search", details: parsed.error.flatten() });
      return;
    }
    const ownerId = response.locals.user?.id as string | undefined;
    const results = retrieveObjects(parsed.data.query, await store.list(ownerId), parsed.data.limit);
    response.json({
      results: results.map((result) => ({ ...result, object: objectSummary(result.object) })),
      status: results.length === 0
        ? "not_found"
        : needsClarification(results)
          ? "needs_clarification"
          : "selected",
      selectedObjectId: results.length > 0 && !needsClarification(results)
        ? results[0].object.id
        : null,
    });
  });

  app.post("/search/frame", async (request, response) => {
    const parsed = frameSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid frame", details: parsed.error.flatten() });
      return;
    }
    const ownerId = response.locals.user?.id as string | undefined;
    const object = await store.get(parsed.data.objectId, ownerId);
    if (!object) {
      response.status(404).json({ error: "Registered object not found" });
      return;
    }

    try {
      const result = await vision.processFrame({ object, imageUri: parsed.data.imageUri });
      response.status(result.status === "model_not_connected" ? 501 : 200).json({ ...result, object });
    } catch (error) {
      console.error("Vision service request failed", error);
      response.status(502).json({
        status: "vision_service_error",
        error: "Vision service unavailable",
      });
    }
  });

  app.post("/search/guidance", async (request, response) => {
    const parsed = guidanceSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid guidance request", details: parsed.error.flatten() });
      return;
    }
    const ownerId = response.locals.user?.id as string | undefined;
    const object = await store.get(parsed.data.objectId, ownerId);
    if (!object) {
      response.status(404).json({ error: "Registered object not found" });
      return;
    }
    const image = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(parsed.data.imageUri);
    if (!image) {
      response.status(400).json({ error: "A JPEG, PNG, or WebP camera image is required" });
      return;
    }
    const [left, top, right, bottom] = parsed.data.box.map((value) => Math.round(value));
    try {
      const guidance = await gemini.generateTuned({
        prompt: [
          `The confirmed target is the user's registered object named "${object.name}".`,
          `Description: ${object.description}.`,
          `The detector located it at pixel box [${left}, ${top}, ${right}, ${bottom}].`,
          "Describe its practical location using visible surfaces and nearby landmarks. Do not mention coordinates.",
        ].join(" "),
        mimeType: image[1] as "image/jpeg" | "image/png" | "image/webp",
        imageBase64: image[2],
      });
      response.json({ guidance });
    } catch (error) {
      console.error("Gemini guidance failed", error);
      response.status(502).json({ error: "Location guidance unavailable" });
    }
  });

  return app;
}

