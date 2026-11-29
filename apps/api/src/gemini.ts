import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import sharp from "sharp";

export type GeminiInput = {
  prompt: string;
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  box?: [number, number, number, number];
  guidanceStyle?: "broad" | "detailed";
  referenceImageBase64?: string;
  referenceMimeType?: "image/jpeg" | "image/png" | "image/webp";
};

export type GeminiLocation = {
  box: [number, number, number, number];
  confidence: number;
};

export interface GeminiGateway {
  generateBase(input: GeminiInput): Promise<string>;
  generateTuned(input: GeminiInput): Promise<string>;
  locateBase?(input: GeminiInput): Promise<GeminiLocation | null>;
}

export class UnconfiguredGeminiGateway implements GeminiGateway {
  async generateBase(): Promise<string> {
    throw new Error("Gemini gateway is not configured");
  }

  async generateTuned(): Promise<string> {
    throw new Error("Gemini gateway is not configured");
  }
}

export class GoogleGeminiGateway implements GeminiGateway {
  private readonly client: GoogleGenAI;

  constructor(
    project: string,
    private readonly location: string,
    private readonly baseModel: string,
    private readonly tunedEndpoint: string,
  ) {
    this.client = new GoogleGenAI({
      vertexai: true,
      project,
      location,
      apiVersion: "v1",
    });
  }

  private async generate(model: string, input: GeminiInput): Promise<string> {
    let imageBase64 = input.imageBase64;
    let mimeType = input.mimeType;
    if (input.box) {
      const image = sharp(Buffer.from(input.imageBase64, "base64"));
      const metadata = await image.metadata();
      const width = metadata.width ?? 1;
      const height = metadata.height ?? 1;
      const [rawLeft, rawTop, rawRight, rawBottom] = input.box;
      const left = Math.max(0, Math.min(width - 1, Math.round(rawLeft)));
      const top = Math.max(0, Math.min(height - 1, Math.round(rawTop)));
      const right = Math.max(left + 1, Math.min(width, Math.round(rawRight)));
      const bottom = Math.max(top + 1, Math.min(height, Math.round(rawBottom)));
      const stroke = Math.max(4, Math.round(Math.min(width, height) * 0.008));
      const overlay = Buffer.from(
        `<svg width="${width}" height="${height}"><rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="none" stroke="#ff0000" stroke-width="${stroke}"/></svg>`,
      );
      imageBase64 = (await image.composite([{ input: overlay }]).jpeg({ quality: 90 }).toBuffer()).toString("base64");
      mimeType = "image/jpeg";
    }
    const hasReference = Boolean(input.referenceImageBase64 && input.referenceMimeType);
    const prompt = input.guidanceStyle === "detailed"
      ? [
          "Help a blind or low-vision user locate the target object marked with a red box.",
          ...(hasReference ? [
            "Compare the registered reference image with the object inside the red box in the current scene.",
            "If they are not the same object, reply with MISMATCH: followed by one short reason.",
            "If they are the same object, begin with MATCH: and continue with the location guidance.",
          ] : []),
          "Reply with one concise sentence describing the surface that supports it and one or two nearby visible landmarks.",
          "Describe only the object inside the red box; do not silently choose another similar object elsewhere in the scene.",
          "Use practical directions such as next to, in front of, behind, or between. Do not give only a broad image region.",
          "If a relationship is uncertain, omit it instead of guessing.",
          "Do not return JSON, code fences, bounding boxes, or coordinates.",
          `User question: ${input.prompt}`,
        ].join("\n")
      : [
          "Help a blind or low-vision user locate the target object marked with a red box.",
          "Reply with exactly one short sentence naming the target and its broad area in the image.",
          "If the target or relationship is uncertain, say so instead of guessing.",
          "Do not return JSON, code fences, bounding boxes, or coordinates.",
          `User question: ${input.prompt}`,
        ].join("\n");
    const imageParts = hasReference
      ? [
          { text: "Registered reference image:" },
          { inlineData: { mimeType: input.referenceMimeType!, data: input.referenceImageBase64! } },
          { text: "Current scene with the detected object marked in red:" },
          { inlineData: { mimeType, data: imageBase64 } },
        ]
      : [{ inlineData: { mimeType, data: imageBase64 } }];
    const response = await this.client.models.generateContent({
      model,
      contents: [{
        role: "user",
        parts: [
          { text: prompt },
          ...imageParts,
        ],
      }],
      config: {
        temperature: 0,
        maxOutputTokens: 128,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
    return response.text?.trim() ?? "";
  }

  generateBase(input: GeminiInput): Promise<string> {
    return this.generate(this.baseModel, input);
  }

  generateTuned(input: GeminiInput): Promise<string> {
    return this.generate(this.tunedEndpoint, input);
  }

  async locateBase(input: GeminiInput): Promise<GeminiLocation | null> {
    if (!input.referenceImageBase64 || !input.referenceMimeType) return null;
    const scene = sharp(Buffer.from(input.imageBase64, "base64"));
    const metadata = await scene.metadata();
    const width = metadata.width ?? 1;
    const height = metadata.height ?? 1;
    const response = await this.client.models.generateContent({
      model: this.baseModel,
      contents: [{
        role: "user",
        parts: [
          {
            text: [
              "Find the exact registered object in the current scene.",
              "The object may be rotated, partly hidden, or showing its back.",
              "Return JSON only: {\"found\":true,\"box_2d\":[ymin,xmin,ymax,xmax],\"confidence\":0.0}.",
              "Coordinates must be integers from 0 to 1000. If it is not visible, return {\"found\":false}.",
              `Object information: ${input.prompt}`,
            ].join("\n"),
          },
          { text: "Registered reference image:" },
          { inlineData: { mimeType: input.referenceMimeType, data: input.referenceImageBase64 } },
          { text: "Current scene:" },
          { inlineData: { mimeType: input.mimeType, data: input.imageBase64 } },
        ],
      }],
      config: {
        temperature: 0,
        maxOutputTokens: 128,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
    try {
      const parsed = JSON.parse(response.text?.trim() ?? "{}") as {
        found?: boolean;
        box_2d?: number[];
        confidence?: number;
      };
      if (!parsed.found || !Array.isArray(parsed.box_2d) || parsed.box_2d.length !== 4) return null;
      const [ymin, xmin, ymax, xmax] = parsed.box_2d.map((value) => Math.max(0, Math.min(1000, value)));
      if (xmax <= xmin || ymax <= ymin) return null;
      return {
        box: [
          Math.round(xmin * width / 1000),
          Math.round(ymin * height / 1000),
          Math.round(xmax * width / 1000),
          Math.round(ymax * height / 1000),
        ],
        confidence: Math.max(0, Math.min(1, parsed.confidence ?? 0.5)),
      };
    } catch {
      return null;
    }
  }
}
