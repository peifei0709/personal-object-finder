import type { RegisteredObject } from "./types.js";
import type { AuthUser, NewObject } from "./store.js";

export type MaybePromise<T> = T | Promise<T>;

export interface DataStore {
  list(ownerId?: string): MaybePromise<RegisteredObject[]>;
  get(id: string, ownerId?: string): MaybePromise<RegisteredObject | undefined>;
  getReferenceImage(id: string, index: number, ownerId?: string): MaybePromise<{ data: Buffer; mimeType: string } | undefined>;
  create(input: NewObject, ownerId?: string): MaybePromise<RegisteredObject>;
  deleteObject(id: string, ownerId?: string): MaybePromise<boolean>;
  registerUser(username: string, password: string): MaybePromise<AuthUser | undefined>;
  authenticateUser(username: string, password: string): MaybePromise<AuthUser | undefined>;
  createSession(userId: string): MaybePromise<string>;
  userForSession(token: string): MaybePromise<AuthUser | undefined>;
  deleteSession(token: string): MaybePromise<void>;
}
