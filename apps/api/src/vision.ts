import type { RegisteredObject } from "./types.js";

export type FrameRequest = {
  object: RegisteredObject;
  imageUri: string;
};

export type VisionResult = {
  status: "model_not_connected" | "no_candidate" | "uncertain" | "matched";
  confidence?: number;
  box?: [number, number, number, number];
  message: string;
};

export interface VisionAdapter {
  processFrame(input: FrameRequest): Promise<VisionResult>;
  status(): Promise<"ok" | "loading" | "error" | "not_connected">;
}

export class NotConnectedVisionAdapter implements VisionAdapter {
  async status(): Promise<"not_connected"> {
    return "not_connected";
  }

  async processFrame(): Promise<VisionResult> {
    return {
      status: "model_not_connected",
      message: "Frame received. Connect Grounding DINO and the Siamese matcher next.",
    };
  }
}

export class HttpVisionAdapter implements VisionAdapter {
  constructor(
    private readonly serviceUrl: string,
    private readonly timeoutMs = 120_000,
  ) {}

  async status(): Promise<"ok" | "loading" | "error"> {
    try {
      const response = await fetch(`${this.serviceUrl.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return "error";
      const body = await response.json() as { status?: string };
      return body.status === "ok" ? "ok" : body.status === "loading" ? "loading" : "error";
    } catch {
      return "error";
    }
  }

  async processFrame(input: FrameRequest): Promise<VisionResult> {
    const response = await fetch(`${this.serviceUrl.replace(/\/$/, "")}/infer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Vision service returned HTTP ${response.status}`);
    }
    return response.json() as Promise<VisionResult>;
  }
}
