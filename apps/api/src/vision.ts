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
}

export class NotConnectedVisionAdapter implements VisionAdapter {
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
    private readonly timeoutMs = 30_000,
  ) {}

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
