import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.js";
import type { GeminiGateway, GeminiInput } from "../src/gemini.js";
import { ObjectStore } from "../src/store.js";
import { NotConnectedVisionAdapter } from "../src/vision.js";

async function start(gemini: GeminiGateway, context: test.TestContext) {
  const store = new ObjectStore();
  context.after(() => store.close());
  const server = createApp(store, new NotConnectedVisionAdapter(), gemini)
    .listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  return (server.address() as AddressInfo).port;
}

test("calls base and tuned Gemini with the same multimodal payload", async (context) => {
  const received: Array<{ model: string; input: GeminiInput }> = [];
  const gemini: GeminiGateway = {
    async generateBase(input) {
      received.push({ model: "base", input });
      return "Base result";
    },
    async generateTuned(input) {
      received.push({ model: "tuned", input });
      return "Tuned result";
    },
  };
  const port = await start(gemini, context);
  const payload = {
    prompt: "Where is the marked target?",
    imageBase64: "aW1hZ2U=",
    mimeType: "image/jpeg",
  };

  const [base, tuned] = await Promise.all([
    fetch(`http://127.0.0.1:${port}/api/gemini`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }),
    fetch(`http://127.0.0.1:${port}/api/fine-tuned-gemini`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }),
  ]);

  assert.deepEqual(await base.json(), { text: "Base result" });
  assert.deepEqual(await tuned.json(), { text: "Tuned result" });
  assert.deepEqual(received, [
    { model: "base", input: payload },
    { model: "tuned", input: payload },
  ]);
});

test("rejects unsupported image types before calling Gemini", async (context) => {
  let called = false;
  const gemini: GeminiGateway = {
    async generateBase() { called = true; return ""; },
    async generateTuned() { called = true; return ""; },
  };
  const port = await start(gemini, context);
  const response = await fetch(`http://127.0.0.1:${port}/api/gemini`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "test", imageBase64: "data", mimeType: "image/gif" }),
  });

  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("serves the browser comparison page", async (context) => {
  const gemini: GeminiGateway = {
    async generateBase() { return ""; },
    async generateTuned() { return ""; },
  };
  const port = await start(gemini, context);
  const response = await fetch(`http://127.0.0.1:${port}/gemini-test`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Base vs Fine-Tuned Gemini/);
  assert.match(html, /\/api\/fine-tuned-gemini/);
});

test("generates detailed Gemini guidance for a confirmed matched object", async (context) => {
  let received: GeminiInput | undefined;
  const gemini: GeminiGateway = {
    async generateBase(input) { received = input; return "The cup is beside the sink."; },
    async generateTuned() { return ""; },
  };
  const store = new ObjectStore();
  context.after(() => store.close());
  const object = store.create({ name: "yellow cup", description: "small yellow bathroom cup" });
  const server = createApp(store, new NotConnectedVisionAdapter(), gemini).listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;

  const response = await fetch(`http://127.0.0.1:${port}/search/guidance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objectId: object.id,
      imageUri: "data:image/jpeg;base64,aW1hZ2U=",
      box: [10, 20, 100, 140],
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    guidance: "The cup is beside the sink.",
    verification: "unverified",
  });
  assert.match(received?.prompt ?? "", /yellow cup/);
  assert.match(received?.prompt ?? "", /10, 20, 100, 140/);
  assert.deepEqual(received?.box, [10, 20, 100, 140]);
});

test("uses Gemini location only through the explicit fallback endpoint", async (context) => {
  let locateCalls = 0;
  const gemini: GeminiGateway = {
    async generateBase() { return ""; },
    async generateTuned() { return ""; },
    async locateBase() {
      locateCalls += 1;
      return { box: [20, 30, 120, 180], confidence: 0.82 };
    },
  };
  const store = new ObjectStore();
  context.after(() => store.close());
  const object = store.create({
    name: "Nivea bottle",
    description: "dark blue lotion bottle",
    referenceImageUris: ["data:image/jpeg;base64,aW1hZ2U="],
  });
  const server = createApp(store, new NotConnectedVisionAdapter(), gemini).listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;

  const response = await fetch(`http://127.0.0.1:${port}/search/locate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objectId: object.id,
      imageUri: "data:image/jpeg;base64,aW1hZ2U=",
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "matched",
    box: [20, 30, 120, 180],
    confidence: 0.82,
    source: "gemini_fallback",
  });
  assert.equal(locateCalls, 1);
});
