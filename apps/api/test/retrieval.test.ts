import assert from "node:assert/strict";
import test from "node:test";
import { needsClarification, retrieveObjects } from "../src/retrieval.js";
import { ObjectStore } from "../src/store.js";
import type { RegisteredObject } from "../src/types.js";

const objects: RegisteredObject[] = [
  {
    id: "1",
    name: "shower shampoo",
    description: "blue bottle used for daily hair washing",
    category: "shampoo",
    context: "bathroom shower",
    createdAt: "2026-11-02T00:00:00.000Z",
  },
  {
    id: "2",
    name: "travel shampoo",
    description: "small clear bottle packed for trips",
    category: "shampoo",
    context: "travel bag",
    createdAt: "2026-11-02T00:00:00.000Z",
  },
];

test("ranks a contextually matching registered object first", () => {
  const results = retrieveObjects("find the shampoo in my shower", objects);
  assert.equal(results[0].object.id, "1");
});

test("requests clarification for a category-only ambiguous query", () => {
  const results = retrieveObjects("find my shampoo", objects);
  assert.equal(needsClarification(results), true);
});

test("returns no results for an unrelated request", () => {
  assert.deepEqual(retrieveObjects("where are my headphones", objects), []);
});

test("stores and retrieves a registered object in SQLite", () => {
  const store = new ObjectStore();
  const created = store.create({
    name: "water bottle",
    description: "blue bottle",
    context: "desk",
  });
  assert.equal(store.get(created.id)?.name, "water bottle");
  assert.equal(store.list().length, 1);
  store.close();
});

