import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { Firestore, Timestamp } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import type { DataStore } from "./dataStore.js";
import type { AuthUser, NewObject } from "./store.js";
import type { RegisteredObject } from "./types.js";

export class FirestoreStore implements DataStore {
  private readonly firestore: Firestore;
  private readonly storage: Storage;

  constructor(
    projectId: string,
    private readonly imageBucket: string,
  ) {
    this.firestore = new Firestore({ projectId });
    this.storage = new Storage({ projectId });
  }

  async list(ownerId?: string): Promise<RegisteredObject[]> {
    if (!ownerId) return [];
    const snapshot = await this.firestore.collection("objects").where("ownerId", "==", ownerId).get();
    return snapshot.docs
      .map((document) => toRegisteredObject(document.id, document.data()))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async get(id: string, ownerId?: string): Promise<RegisteredObject | undefined> {
    if (!ownerId) return undefined;
    const document = await this.firestore.collection("objects").doc(id).get();
    if (!document.exists || document.get("ownerId") !== ownerId) return undefined;
    return toRegisteredObject(document.id, document.data() ?? {});
  }

  async getReferenceImage(id: string, index: number, ownerId?: string): Promise<{ data: Buffer; mimeType: string } | undefined> {
    const object = await this.get(id, ownerId);
    const uri = object?.referenceImageUris?.[index];
    const match = uri && /^gs:\/\/([^/]+)\/(.+)$/.exec(uri);
    if (!match || match[1] !== this.imageBucket) return undefined;
    const file = this.storage.bucket(match[1]).file(match[2]);
    const [exists] = await file.exists();
    if (!exists) return undefined;
    const [[data], [metadata]] = await Promise.all([file.download(), file.getMetadata()]);
    return { data, mimeType: metadata.contentType ?? "image/jpeg" };
  }

  async create(input: NewObject, ownerId?: string): Promise<RegisteredObject> {
    if (!ownerId) throw new Error("An owner is required for cloud object registration");
    const id = randomUUID();
    const sourceImages = input.referenceImageUris?.length
      ? input.referenceImageUris
      : input.referenceImageUri
        ? [input.referenceImageUri]
        : [];
    const referenceImageUris = await Promise.all(
      sourceImages.map((image, index) => this.uploadImage(ownerId, id, index, image)),
    );
    const object: RegisteredObject = {
      id,
      ownerId,
      name: input.name,
      description: input.description,
      ...(input.category ? { category: input.category } : {}),
      ...(input.context ? { context: input.context } : {}),
      referenceImageUris,
      referenceImageUri: referenceImageUris[0],
      createdAt: new Date().toISOString(),
    };
    await this.firestore.collection("objects").doc(id).set(object);
    return object;
  }

  async deleteObject(id: string, ownerId?: string): Promise<boolean> {
    const object = await this.get(id, ownerId);
    if (!object || !ownerId) return false;
    // Restrict cleanup to this account's object folder, including all reference views.
    await this.storage.bucket(this.imageBucket).deleteFiles({ prefix: `users/${ownerId}/objects/${id}/` });
    await this.firestore.collection("objects").doc(id).delete();
    return true;
  }

  async registerUser(username: string, password: string): Promise<AuthUser | undefined> {
    const normalized = username.trim().toLowerCase();
    const user: AuthUser = { id: randomUUID(), username: username.trim(), createdAt: new Date().toISOString() };
    const salt = randomBytes(16);
    const passwordHash = `${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
    const usernameRef = this.firestore.collection("usernames").doc(normalized);
    const userRef = this.firestore.collection("users").doc(user.id);
    const created = await this.firestore.runTransaction(async (transaction) => {
      if ((await transaction.get(usernameRef)).exists) return false;
      transaction.create(usernameRef, { userId: user.id });
      transaction.create(userRef, { ...user, usernameLower: normalized, passwordHash });
      return true;
    });
    return created ? user : undefined;
  }

  async authenticateUser(username: string, password: string): Promise<AuthUser | undefined> {
    const usernameDocument = await this.firestore.collection("usernames").doc(username.trim().toLowerCase()).get();
    const userId = usernameDocument.get("userId");
    if (!userId) return undefined;
    const document = await this.firestore.collection("users").doc(String(userId)).get();
    if (!document.exists) return undefined;
    const [saltHex, expectedHex] = String(document.get("passwordHash")).split(":");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
    return {
      id: document.id,
      username: String(document.get("username")),
      createdAt: String(document.get("createdAt")),
    };
  }

  async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.firestore.collection("sessions").doc(hashToken(token)).set({
      userId,
      expiresAt: Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1_000),
    });
    return token;
  }

  async userForSession(token: string): Promise<AuthUser | undefined> {
    const session = await this.firestore.collection("sessions").doc(hashToken(token)).get();
    const expiresAt = session.get("expiresAt") as Timestamp | undefined;
    if (!session.exists || !expiresAt || expiresAt.toMillis() <= Date.now()) return undefined;
    const user = await this.firestore.collection("users").doc(String(session.get("userId"))).get();
    if (!user.exists) return undefined;
    return { id: user.id, username: String(user.get("username")), createdAt: String(user.get("createdAt")) };
  }

  async deleteSession(token: string): Promise<void> {
    await this.firestore.collection("sessions").doc(hashToken(token)).delete();
  }

  private async uploadImage(ownerId: string, objectId: string, index: number, image: string): Promise<string> {
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/s.exec(image);
    if (!match) throw new Error("Registration images must be JPEG, PNG, or WebP data URIs");
    const extension = match[1] === "image/png" ? "png" : match[1] === "image/webp" ? "webp" : "jpg";
    const objectName = `users/${ownerId}/objects/${objectId}/reference-${index + 1}.${extension}`;
    await this.storage.bucket(this.imageBucket).file(objectName).save(Buffer.from(match[2], "base64"), {
      contentType: match[1],
      resumable: false,
      metadata: { cacheControl: "private, max-age=3600" },
    });
    return `gs://${this.imageBucket}/${objectName}`;
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function toRegisteredObject(id: string, value: Record<string, unknown>): RegisteredObject {
  const images = Array.isArray(value.referenceImageUris) ? value.referenceImageUris.map(String) : [];
  return {
    id,
    ownerId: value.ownerId == null ? undefined : String(value.ownerId),
    name: String(value.name),
    description: String(value.description),
    category: value.category == null ? undefined : String(value.category),
    context: value.context == null ? undefined : String(value.context),
    referenceImageUris: images,
    referenceImageUri: images[0],
    createdAt: String(value.createdAt),
  };
}
