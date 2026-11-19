import cors from "cors";
import express from "express";
import { z } from "zod";
import { needsClarification, retrieveObjects } from "./retrieval.js";
import { ObjectStore } from "./store.js";
import { NotConnectedVisionAdapter, type VisionAdapter } from "./vision.js";
import { type GeminiGateway, UnconfiguredGeminiGateway } from "./gemini.js";
import { geminiTestPage } from "./geminiTestPage.js";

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
  store = new ObjectStore(),
  vision: VisionAdapter = new NotConnectedVisionAdapter(),
  gemini: GeminiGateway = new UnconfiguredGeminiGateway(),
  requireAuthentication = false,
) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "25mb" }));

  function objectSummary(object: ReturnType<ObjectStore["list"]>[number]) {
    const { referenceImageUri: _legacyImage, referenceImageUris: images = [], ...summary } = object;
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

  function authenticatedUser(request: express.Request) {
    const token = bearerToken(request);
    return token ? store.userForSession(token) : undefined;
  }

  function requireUser(request: express.Request, response: express.Response, next: express.NextFunction) {
    if (!requireAuthentication || authenticatedUser(request)) {
      next();
      return;
    }
    response.status(401).json({ error: "Authentication required" });
  }

  function authResponse(user: { id: string; username: string; createdAt: string }) {
    return { user, token: store.createSession(user.id) };
  }

  app.post("/auth/register", (request, response) => {
    const parsed = authSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid username or password", details: parsed.error.flatten() });
      return;
    }
    const user = store.registerUser(parsed.data.username, parsed.data.password);
    if (!user) {
      response.status(409).json({ error: "Username is already taken" });
      return;
    }
    response.status(201).json(authResponse(user));
  });

  app.post("/auth/login", (request, response) => {
    const parsed = authSchema.safeParse(request.body);
    const user = parsed.success
      ? store.authenticateUser(parsed.data.username, parsed.data.password)
      : undefined;
    if (!user) {
      response.status(401).json({ error: "Invalid username or password" });
      return;
    }
    response.json(authResponse(user));
  });

  app.get("/auth/me", (request, response) => {
    const user = authenticatedUser(request);
    if (!user) {
      response.status(401).json({ error: "Invalid or expired session" });
      return;
    }
    response.json({ user });
  });

  app.post("/auth/logout", (request, response) => {
    const token = bearerToken(request);
    if (token) store.deleteSession(token);
    response.status(204).end();
  });

  app.use(["/objects", "/objects/search", "/search/frame"], requireUser);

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

  app.get("/objects", (_request, response) => {
    response.json({ objects: store.list().map(objectSummary) });
  });

  app.post("/objects", (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid registration", details: parsed.error.flatten() });
      return;
    }
    response.status(201).json({ object: objectSummary(store.create(parsed.data)) });
  });

  app.post("/objects/search", (request, response) => {
    const parsed = searchSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid search", details: parsed.error.flatten() });
      return;
    }
    const results = retrieveObjects(parsed.data.query, store.list(), parsed.data.limit);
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
    const object = store.get(parsed.data.objectId);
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

  return app;
}

