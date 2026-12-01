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
    async generateBase() { throw new Error("Guidance must use the trained endpoint"); },
    async generateTuned(input) { received = input; return "The cup is beside the sink."; },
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
    guidanceModel: "fine_tuned_gemini",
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

test("passes all one to five reference views to Gemini guidance and location", async (context) => {
  const received: GeminiInput[] = [];
  const gemini: GeminiGateway = {
    async generateBase() { throw new Error("Guidance must use the trained endpoint"); },
    async generateTuned(input) { received.push(input); return JSON.stringify({ verification: "match", guidance: "On the table." }); },
    async locateBase(input) { received.push(input); return { box: [1, 2, 30, 40], confidence: 0.8 }; },
  };
  const store = new ObjectStore();
  context.after(() => store.close());
  const server = createApp(store, new NotConnectedVisionAdapter(), gemini).listen(0, "127.0.0.1");
  context.after(() => server.close());
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  for (const count of [1, 2, 5]) {
    const references = Array.from({ length: count }, (_, i) => Buffer.from(`view-${i}`).toString("base64"));
    const object = store.create({ name: "lotion", description: "same bottle from several angles", referenceImageUris: references.map(data => `data:image/jpeg;base64,${data}`) });
    for (const path of ["guidance", "locate"]) {
      const response = await fetch(`http://127.0.0.1:${port}/search/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ objectId: object.id, imageUri: "data:image/jpeg;base64,aW1hZ2U=", box: [1, 2, 30, 40] }) });
      assert.equal(response.status, 200);
      assert.deepEqual(received.at(-1)?.referenceImages?.map(view => view.data), references);
    }
  }
});

test("does not confirm an inverted tuned-Gemini box or silently call the base model", async context => {
  const store = new ObjectStore(); context.after(() => store.close());
  const object = store.create({ name: "lotion", description: "", referenceImageUris: ["data:image/jpeg;base64,aW1hZ2U="] });
  const gemini: GeminiGateway = {
    async generateBase() { throw new Error("Unexpected base fallback"); },
    async generateTuned() { return JSON.stringify({ verification: "match", box_2d: [248,656,383,0], guidance: "On the table." }); },
  };
  const server = createApp(store, new NotConnectedVisionAdapter(), gemini).listen(0,"127.0.0.1");
  context.after(() => server.close());await new Promise<void>(resolve => server.once("listening",resolve));
  const port = (server.address() as AddressInfo).port;
  const result = await fetch(`http://127.0.0.1:${port}/search/guidance`, { method: "POST", headers: { "Content-Type":"application/json" }, body: JSON.stringify({objectId:object.id,imageUri:"data:image/jpeg;base64,aW1hZ2U=",box:[1,2,30,40]}) });
  assert.equal(result.status,200);
  const body = await result.json() as {verification:string;box_2d?:unknown;guidanceModel:string};
  assert.equal(body.verification,"unverified");assert.equal(body.box_2d,undefined);assert.equal(body.guidanceModel,"fine_tuned_gemini");
});

test("explicit baseline comparison uses base Gemini with the same reference verification contract", async context => {
  const store=new ObjectStore();context.after(()=>store.close());
  const object=store.create({name:"cup",description:"",referenceImageUris:["data:image/jpeg;base64,aW1hZ2U="]});
  let views=0;
  const gemini: GeminiGateway={
    async generateBase(input){views=input.referenceImages?.length??0;return JSON.stringify({verification:"match",box_2d:[100,200,500,600],guidance:"On the table, beside the laptop."});},
    async generateTuned(){throw new Error("The explicit baseline must not call the tuned model");},
  };
  const server=createApp(store,new NotConnectedVisionAdapter(),gemini).listen(0,"127.0.0.1");context.after(()=>server.close());
  await new Promise<void>(resolve=>server.once("listening",resolve));const port=(server.address() as AddressInfo).port;
  const response=await fetch(`http://127.0.0.1:${port}/search/guidance`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({objectId:object.id,imageUri:"data:image/jpeg;base64,aW1hZ2U=",box:[10,20,100,140],modelVariant:"base"})});
  assert.equal(response.status,200);const body=await response.json() as {guidanceModel:string;verification:string};
  assert.equal(body.guidanceModel,"base_gemini");assert.equal(body.verification,"match");assert.equal(views,1);
});
