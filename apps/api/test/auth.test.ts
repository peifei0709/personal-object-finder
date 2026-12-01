import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { ObjectStore } from "../src/store.js";

async function withServer(run: (url: string) => Promise<void>) {
  const store = new ObjectStore();
  const server = createApp(store, undefined, undefined, true).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Server did not start");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    store.close();
  }
}

test("registers, authenticates, and logs out a user", async () => {
  await withServer(async (url) => {
    const registration = await fetch(`${url}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "student_6", password: "accessible-object" }),
    });
    assert.equal(registration.status, 201);
    const registered = await registration.json() as { token: string; user: { username: string } };
    assert.equal(registered.user.username, "student_6");

    const me = await fetch(`${url}/auth/me`, {
      headers: { Authorization: `Bearer ${registered.token}` },
    });
    assert.equal(me.status, 200);

    const logout = await fetch(`${url}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${registered.token}` },
    });
    assert.equal(logout.status, 204);
    assert.equal((await fetch(`${url}/auth/me`, {
      headers: { Authorization: `Bearer ${registered.token}` },
    })).status, 401);
  });
});

test("rejects duplicate usernames and protects object endpoints", async () => {
  await withServer(async (url) => {
    assert.equal((await fetch(`${url}/objects`)).status, 401);
    const credentials = { username: "same_user", password: "password-123" };
    const create = () => fetch(`${url}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
    assert.equal((await create()).status, 201);
    assert.equal((await create()).status, 409);
  });
});

test("keeps registered objects isolated by account", async () => {
  await withServer(async (url) => {
    async function account(username: string) {
      const response = await fetch(`${url}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: "password-123" }),
      });
      return await response.json() as { token: string };
    }
    const first = await account("first_user");
    const second = await account("second_user");
    const created = await fetch(`${url}/objects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${first.token}` },
      body: JSON.stringify({
        name: "yellow cup",
        description: "my yellow bathroom cup",
        referenceImageUris: ["data:image/jpeg;base64,AA=="],
      }),
    });
    assert.equal(created.status, 201);
    const firstObjects = await fetch(`${url}/objects`, {
      headers: { Authorization: `Bearer ${first.token}` },
    }).then((response) => response.json()) as { objects: unknown[] };
    const secondObjects = await fetch(`${url}/objects`, {
      headers: { Authorization: `Bearer ${second.token}` },
    }).then((response) => response.json()) as { objects: unknown[] };
    assert.equal(firstObjects.objects.length, 1);
    assert.equal(secondObjects.objects.length, 0);
  });
});

test("registers an object without a description", async () => {
  await withServer(async (url) => {
    const account = await fetch(`${url}/auth/register`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "optional_description", password: "password-123" }),
    }).then(response => response.json()) as { token: string };
    for (const description of [undefined, ""]) {
      const response = await fetch(`${url}/objects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${account.token}` },
        body: JSON.stringify({ name: "my bottle", description, referenceImageUris: ["data:image/jpeg;base64,AA=="] }),
      });
      assert.equal(response.status, 201);
    }
  });
});

test("deletes only the owner's object and removes its references and search result", async () => {
  await withServer(async (url) => {
    async function account(username: string) {
      const response = await fetch(`${url}/auth/register`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: "password-123" }),
      });
      return await response.json() as { token: string };
    }
    const owner = await account("delete_owner"), other = await account("delete_other");
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${owner.token}` };
    const registered = await fetch(`${url}/objects`, {
      method: "POST", headers,
      body: JSON.stringify({ name: "purple bottle", referenceImageUris: ["data:image/jpeg;base64,AA==", "data:image/jpeg;base64,AQ=="] }),
    }).then(response => response.json()) as { object: { id: string } };
    const route = `${url}/objects/${registered.object.id}`;
    assert.equal((await fetch(route, { method: "DELETE" })).status, 401);
    assert.equal((await fetch(route, { method: "DELETE", headers: { Authorization: `Bearer ${other.token}` } })).status, 404);
    assert.equal((await fetch(`${route}/reference-images/0`, { headers })).status, 200);
    assert.equal((await fetch(route, { method: "DELETE", headers })).status, 204);
    for (const index of [0, 1]) assert.equal((await fetch(`${route}/reference-images/${index}`, { headers })).status, 404);
    const list = await fetch(`${url}/objects`, { headers }).then(response => response.json()) as { objects: unknown[] };
    assert.equal(list.objects.length, 0);
    const search = await fetch(`${url}/objects/search`, { method: "POST", headers, body: JSON.stringify({ query: "purple bottle" }) }).then(response => response.json()) as { results: unknown[] };
    assert.equal(search.results.length, 0);
    assert.equal((await fetch(route, { method: "DELETE", headers })).status, 404);
  });
});
