import assert from "node:assert/strict";
import test from "node:test";
import { ObjectStore } from "../src/store.js";


test("stores and retrieves multiple ordered reference images", (context) => {
  const store = new ObjectStore();
  context.after(() => store.close());
  const referenceImageUris = [
    "data:image/jpeg;base64,front",
    "data:image/jpeg;base64,left",
    "data:image/jpeg;base64,right",
    "data:image/jpeg;base64,top",
    "data:image/jpeg;base64,room",
  ];

  const created = store.create({
    name: "yellow mug",
    description: "yellow ceramic mug",
    referenceImageUris,
  });
  const loaded = store.get(created.id);

  assert.deepEqual(loaded?.referenceImageUris, referenceImageUris);
  assert.equal(loaded?.referenceImageUri, referenceImageUris[0]);
});

test("converts a legacy single reference image into an array", (context) => {
  const store = new ObjectStore();
  context.after(() => store.close());
  const created = store.create({
    name: "keys",
    description: "silver keys",
    referenceImageUri: "data:image/jpeg;base64,legacy",
  });

  assert.deepEqual(store.get(created.id)?.referenceImageUris, ["data:image/jpeg;base64,legacy"]);
});
