import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.js";
import { ObjectStore } from "../src/store.js";
import type { VisionAdapter } from "../src/vision.js";

test("passes a registered object and camera frame to the vision adapter", async (context) => {
  const store = new ObjectStore();
  context.after(() => store.close());
  const referenceImageUris = ["data:image/jpeg;base64,ZnJvbnQ=", "data:image/png;base64,YmFjaw=="];
  const object = store.create({ name: "water bottle", description: "blue metal bottle", referenceImageUris });
  let receivedObjectId: string | undefined;
  const vision: VisionAdapter = {
    async status() { return "ok"; },
    async processFrame(input) {
      receivedObjectId = input.object.id;
      assert.deepEqual(input.object.referenceImageUris, referenceImageUris);
      assert.equal(input.imageUri, "data:image/jpeg;base64,frame");
      return { status: "matched", confidence: 0.91, message: "Target matched" };
    },
  };
  const server = createApp(store, vision).listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/search/frame`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectId: object.id, imageUri: "data:image/jpeg;base64,frame" }),
  });
  const body = await response.json() as { status: string; confidence: number };

  assert.equal(response.status, 200);
  assert.equal(body.status, "matched");
  assert.equal(body.confidence, 0.91);
  assert.equal(receivedObjectId, object.id);
});

test("keeps the placeholder response explicit when no model service is configured", async (context) => {
  const store = new ObjectStore();
  context.after(() => store.close());
  const object = store.create({ name: "keys", description: "silver keys" });
  const server = createApp(store).listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/search/frame`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectId: object.id, imageUri: "frame" }),
  });
  const body = await response.json() as { status: string };

  assert.equal(response.status, 501);
  assert.equal(body.status, "model_not_connected");
});
