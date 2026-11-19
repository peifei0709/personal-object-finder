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
