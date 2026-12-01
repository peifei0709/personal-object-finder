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
  description: z.string().trim().max(500).optional().default(""),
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
  modelVariant: z.enum(["base", "tuned"]).default("tuned"),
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
  async function loadReferenceViews(object: { id: string; referenceImageUris?: string[]; referenceImageUri?: string }, ownerId?: string) {
    const count = Math.min(5, object.referenceImageUris?.length || (object.referenceImageUri ? 1 : 0));
    const views = await Promise.all(Array.from({ length: count }, (_, index) => store.getReferenceImage(object.id, index, ownerId)));
    return views.filter((view) => view !== undefined && view !== null).map((view) => ({
      data: view.data.toString("base64"),
      mimeType: view.mimeType as "image/jpeg" | "image/png" | "image/webp",
    }));
  }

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

  app.use(["/objects", "/objects/search", "/search/frame", "/search/locate", "/search/guidance", "/vision/status"], requireUser);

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

  app.get("/vision/status", async (_request, response) => {
    const status = await vision.status();
    response.status(status === "error" ? 503 : 200).json({ status });
  });

  app.get("/objects", async (_request, response) => {
    const ownerId = response.locals.user?.id as string | undefined;
    response.json({ objects: (await store.list(ownerId)).map(objectSummary) });
  });

  app.delete("/objects/:id", async (request, response) => {
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ error: "Invalid object ID" }); return; }
    const ownerId = response.locals.user?.id as string | undefined;
    if (!await store.deleteObject(id.data, ownerId)) {
      response.status(404).json({ error: "Object not found" }); return;
    }
    response.status(204).send();
  });

  app.get("/objects/:id/reference-images/:index", async (request, response) => {
    const id = z.string().uuid().safeParse(request.params.id);
    const index = z.coerce.number().int().min(0).max(4).safeParse(request.params.index);
    if (!id.success || !index.success) {
      response.status(400).json({ error: "Invalid reference image request" });
      return;
    }
    const ownerId = response.locals.user?.id as string | undefined;
    const image = await store.getReferenceImage(id.data, index.data, ownerId);
    if (!image) {
      response.status(404).json({ error: "Reference image not found" });
      return;
    }
    response.set("Cache-Control", "private, max-age=300");
    response.type(image.mimeType).send(image.data);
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
      const views = await loadReferenceViews(object, ownerId);
      const referenceImageUris = views.map(view => `data:${view.mimeType};base64,${view.data}`);
      const result = await vision.processFrame({ object: { ...object, referenceImageUris }, imageUri: parsed.data.imageUri });
      response.status(result.status === "model_not_connected" ? 501 : 200).json({ ...result, object });
    } catch (error) {
      console.error("Vision service request failed", error);
      response.status(502).json({
        status: "vision_service_error",
        error: "Vision service unavailable",
      });
    }
  });

  app.post("/search/locate", async (request, response) => {
    const parsed = frameSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid fallback location request", details: parsed.error.flatten() });
      return;
    }
    if (!gemini.locateBase) {
      response.status(501).json({ error: "Gemini location fallback is not configured" });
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
    const references = await loadReferenceViews(object, ownerId);
    if (!references.length) {
      response.status(409).json({ error: "The object has no stored reference image" });
      return;
    }
    try {
      const location = await gemini.locateBase({
        prompt: `Name: ${object.name}. Description: ${object.description}.`,
        imageBase64: image[2],
        mimeType: image[1] as "image/jpeg" | "image/png" | "image/webp",
        referenceImages: references,
      });
      response.json(location
        ? { status: "matched", ...location, source: "gemini_fallback" }
        : { status: "no_candidate", source: "gemini_fallback" });
    } catch (error) {
      console.error("Gemini location fallback failed", error);
      response.status(502).json({ error: "Gemini location fallback unavailable" });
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
      const references = await loadReferenceViews(object, ownerId);
      const input = {
        prompt: [
          `The confirmed target is the user's registered object named "${object.name}".`,
          `Description: ${object.description}.`,
          `The detector located it at pixel box [${left}, ${top}, ${right}, ${bottom}].`,
          "Describe its practical location using visible surfaces and nearby landmarks. Do not mention coordinates.",
        ].join(" "),
        mimeType: image[1] as "image/jpeg" | "image/png" | "image/webp",
        imageBase64: image[2],
        box: parsed.data.box,
      } as const;
      const guidanceInput = {
        ...input,
        guidanceStyle: "detailed" as const,
        referenceImages: references,
      };
      const guidanceModel = parsed.data.modelVariant === "base" ? "base_gemini" : "fine_tuned_gemini";
      const detailedGuidance = await (parsed.data.modelVariant === "base" ? gemini.generateBase(guidanceInput) : gemini.generateTuned(guidanceInput));
      let finalBox2d: number[] | undefined;
      let verifiedMatch = false;
      let cleanedDetail = detailedGuidance;
      let mismatch = /^MISMATCH\s*:/i.test(detailedGuidance);
      try {
        const final = JSON.parse(detailedGuidance) as {
          verification?: "match" | "mismatch";
          box_2d?: number[] | null;
          guidance?: string;
        };
        mismatch = final.verification === "mismatch";
        verifiedMatch = final.verification === "match";
        cleanedDetail = final.guidance?.trim() ?? "";
        if (Array.isArray(final.box_2d) && final.box_2d.length === 4 && final.box_2d.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000)
          && final.box_2d[0] < final.box_2d[2] && final.box_2d[1] < final.box_2d[3]) {
          finalBox2d = final.box_2d.map((value) => Math.max(0, Math.min(1000, Math.round(value))));
        }
      } catch {
        cleanedDetail = detailedGuidance.replace(/^(?:MATCH|MISMATCH)\s*:\s*/i, "").trim();
      }
      if (mismatch) {
        response.json({
          guidance: `Possible detection error. ${cleanedDetail} Please scan the object again from another angle.`,
          verification: "mismatch",
          guidanceModel,
        });
        return;
      }
      response.json({
        guidance: cleanedDetail,
        guidanceModel,
        verification: references.length && verifiedMatch && finalBox2d ? "match" : "unverified",
        ...(finalBox2d ? { box_2d: finalBox2d } : {}),
      });
    } catch (error) {
      console.error("Gemini guidance failed", error);
      response.status(502).json({ error: "Location guidance unavailable" });
    }
  });

  return app;
}

