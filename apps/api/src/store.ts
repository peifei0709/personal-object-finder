import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { RegisteredObject } from "./types.js";

export type NewObject = Omit<RegisteredObject, "id" | "createdAt">;
export type AuthUser = { id: string; username: string; createdAt: string };

export class ObjectStore {
  private readonly database: DatabaseSync;

  constructor(databasePath = ":memory:") {
    if (databasePath !== ":memory:") mkdirSync(dirname(resolve(databasePath)), { recursive: true });
    this.database = new DatabaseSync(databasePath);
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS registered_objects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT,
        context TEXT,
        reference_image_uri TEXT,
        reference_image_uris TEXT,
        owner_id TEXT,
        created_at TEXT NOT NULL
      )
    `);
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
    const columns = this.database.prepare("PRAGMA table_info(registered_objects)").all() as Array<{ name: string }>;
    if (!columns.some((column) => column.name === "reference_image_uris")) {
      this.database.exec("ALTER TABLE registered_objects ADD COLUMN reference_image_uris TEXT");
    }
    if (!columns.some((column) => column.name === "owner_id")) {
      this.database.exec("ALTER TABLE registered_objects ADD COLUMN owner_id TEXT");
    }
  }

  list(ownerId?: string): RegisteredObject[] {
    const rows = this.database.prepare(`
      SELECT id, name, description, category, context,
             reference_image_uri AS referenceImageUri,
             reference_image_uris AS referenceImageUrisJson,
             owner_id AS ownerId,
             created_at AS createdAt
      FROM registered_objects
      WHERE (? IS NULL OR owner_id = ?)
      ORDER BY created_at DESC
    `).all(ownerId ?? null, ownerId ?? null);
    return rows.map(toRegisteredObject);
  }

  get(id: string, ownerId?: string): RegisteredObject | undefined {
    const row = this.database.prepare(`
      SELECT id, name, description, category, context,
             reference_image_uri AS referenceImageUri,
             reference_image_uris AS referenceImageUrisJson,
             owner_id AS ownerId,
             created_at AS createdAt
      FROM registered_objects
      WHERE id = ? AND (? IS NULL OR owner_id = ?)
    `).get(id, ownerId ?? null, ownerId ?? null);
    return row ? toRegisteredObject(row) : undefined;
  }

  getReferenceImage(id: string, index: number, ownerId?: string): { data: Buffer; mimeType: string } | undefined {
    const object = this.get(id, ownerId);
    const uri = object?.referenceImageUris?.[index];
    const match = uri && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(uri);
    return match ? { data: Buffer.from(match[2], "base64"), mimeType: match[1] } : undefined;
  }

  create(input: NewObject, ownerId?: string): RegisteredObject {
    const object: RegisteredObject = {
      id: randomUUID(),
      ownerId,
      createdAt: new Date().toISOString(),
      ...input,
    };
    const referenceImageUris = object.referenceImageUris?.length
      ? object.referenceImageUris
      : object.referenceImageUri
        ? [object.referenceImageUri]
        : [];
    object.referenceImageUris = referenceImageUris;
    object.referenceImageUri = referenceImageUris[0];
    this.database.prepare(`
      INSERT INTO registered_objects (
        id, name, description, category, context, reference_image_uri, reference_image_uris, owner_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      object.id,
      object.name,
      object.description,
      object.category ?? null,
      object.context ?? null,
      object.referenceImageUri ?? null,
      JSON.stringify(referenceImageUris),
      ownerId ?? null,
      object.createdAt,
    );
    return object;
  }

  deleteObject(id: string, ownerId?: string): boolean {
    const result = this.database.prepare("DELETE FROM registered_objects WHERE id = ? AND (? IS NULL OR owner_id = ?)")
      .run(id, ownerId ?? null, ownerId ?? null);
    return result.changes > 0;
  }

  registerUser(username: string, password: string): AuthUser | undefined {
    const user: AuthUser = {
      id: randomUUID(),
      username: username.trim(),
      createdAt: new Date().toISOString(),
    };
    const salt = randomBytes(16);
    const passwordHash = `${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
    try {
      this.database.prepare(`
        INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)
      `).run(user.id, user.username, passwordHash, user.createdAt);
      return user;
    } catch (error) {
      if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) return undefined;
      throw error;
    }
  }

  authenticateUser(username: string, password: string): AuthUser | undefined {
    const row = this.database.prepare(`
      SELECT id, username, password_hash AS passwordHash, created_at AS createdAt
      FROM users WHERE username = ? COLLATE NOCASE
    `).get(username.trim()) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    const [saltHex, expectedHex] = String(row.passwordHash).split(":");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
    return { id: String(row.id), username: String(row.username), createdAt: String(row.createdAt) };
  }

  createSession(userId: string): string {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString();
    this.database.prepare(`
      INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)
    `).run(hashToken(token), userId, expiresAt);
    return token;
  }

  userForSession(token: string): AuthUser | undefined {
    const row = this.database.prepare(`
      SELECT users.id, users.username, users.created_at AS createdAt
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashToken(token), new Date().toISOString()) as Record<string, unknown> | undefined;
    return row
      ? { id: String(row.id), username: String(row.username), createdAt: String(row.createdAt) }
      : undefined;
  }

  deleteSession(token: string): void {
    this.database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  close(): void {
    this.database.close();
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function toRegisteredObject(row: unknown): RegisteredObject {
  const value = row as Record<string, unknown>;
  let referenceImageUris: string[] = [];
  if (value.referenceImageUrisJson != null) {
    try {
      const parsed = JSON.parse(String(value.referenceImageUrisJson));
      if (Array.isArray(parsed)) referenceImageUris = parsed.map(String).filter(Boolean).slice(0, 5);
    } catch {
      referenceImageUris = [];
    }
  }
  const legacyReference = value.referenceImageUri == null ? undefined : String(value.referenceImageUri);
  if (referenceImageUris.length === 0 && legacyReference) referenceImageUris = [legacyReference];
  return {
    id: String(value.id),
    ownerId: value.ownerId == null ? undefined : String(value.ownerId),
    name: String(value.name),
    description: String(value.description),
    category: value.category == null ? undefined : String(value.category),
    context: value.context == null ? undefined : String(value.context),
    referenceImageUris,
    referenceImageUri: referenceImageUris[0],
    createdAt: String(value.createdAt),
  };
}

