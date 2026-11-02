import cors from "cors";
import express from "express";
import { z } from "zod";
import { needsClarification, retrieveObjects } from "./retrieval.js";
import { ObjectStore } from "./store.js";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  category: z.string().trim().max(100).optional(),
  context: z.string().trim().max(200).optional(),
  referenceImageUri: z.string().trim().max(5_000_000).optional(),
});

const searchSchema = z.object({
  query: z.string().trim().min(1).max(300),
  limit: z.number().int().min(1).max(10).default(3),
});

const frameSchema = z.object({
  objectId: z.string().uuid(),
  imageUri: z.string().trim().min(1).max(5_000_000),
});

export function createApp(store = new ObjectStore()) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "object-finder-api" });
  });

  app.get("/objects", (_request, response) => {
    response.json({ objects: store.list() });
  });

  app.post("/objects", (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid registration", details: parsed.error.flatten() });
      return;
    }
    response.status(201).json({ object: store.create(parsed.data) });
  });

  app.post("/objects/search", (request, response) => {
    const parsed = searchSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid search", details: parsed.error.flatten() });
      return;
    }
    const results = retrieveObjects(parsed.data.query, store.list(), parsed.data.limit);
    response.json({
      results,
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

  app.post("/search/frame", (request, response) => {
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

    response.status(501).json({
      status: "model_not_connected",
      object,
      message: "Frame received. Connect Grounding DINO and the Siamese matcher next.",
    });
  });

  return app;
}

