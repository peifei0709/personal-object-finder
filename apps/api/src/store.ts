import { randomUUID } from "node:crypto";
import type { RegisteredObject } from "./types.js";

export type NewObject = Omit<RegisteredObject, "id" | "createdAt">;

export class ObjectStore {
  private readonly objects = new Map<string, RegisteredObject>();

  list(): RegisteredObject[] {
    return [...this.objects.values()];
  }

  get(id: string): RegisteredObject | undefined {
    return this.objects.get(id);
  }

  create(input: NewObject): RegisteredObject {
    const object: RegisteredObject = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...input,
    };
    this.objects.set(object.id, object);
    return object;
  }
}

