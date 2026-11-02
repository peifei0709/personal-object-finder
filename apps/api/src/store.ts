import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { RegisteredObject } from "./types.js";

export type NewObject = Omit<RegisteredObject, "id" | "createdAt">;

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
        created_at TEXT NOT NULL
      )
    `);
  }

  list(): RegisteredObject[] {
    const rows = this.database.prepare(`
      SELECT id, name, description, category, context,
             reference_image_uri AS referenceImageUri,
             created_at AS createdAt
      FROM registered_objects
      ORDER BY created_at DESC
    `).all();
    return rows.map(toRegisteredObject);
  }

  get(id: string): RegisteredObject | undefined {
    const row = this.database.prepare(`
      SELECT id, name, description, category, context,
             reference_image_uri AS referenceImageUri,
             created_at AS createdAt
      FROM registered_objects
      WHERE id = ?
    `).get(id);
    return row ? toRegisteredObject(row) : undefined;
  }

  create(input: NewObject): RegisteredObject {
    const object: RegisteredObject = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...input,
    };
    this.database.prepare(`
      INSERT INTO registered_objects (
        id, name, description, category, context, reference_image_uri, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      object.id,
      object.name,
      object.description,
      object.category ?? null,
      object.context ?? null,
      object.referenceImageUri ?? null,
      object.createdAt,
    );
    return object;
  }

  close(): void {
    this.database.close();
  }
}

function toRegisteredObject(row: unknown): RegisteredObject {
  const value = row as Record<string, unknown>;
  return {
    id: String(value.id),
    name: String(value.name),
    description: String(value.description),
    category: value.category == null ? undefined : String(value.category),
    context: value.context == null ? undefined : String(value.context),
    referenceImageUri: value.referenceImageUri == null ? undefined : String(value.referenceImageUri),
    createdAt: String(value.createdAt),
  };
}

