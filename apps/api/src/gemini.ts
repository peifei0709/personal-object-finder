import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export type GeminiInput = {
  prompt: string;
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
};

export interface GeminiGateway {
  generateBase(input: GeminiInput): Promise<string>;
  generateTuned(input: GeminiInput): Promise<string>;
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
    const prompt = [
      "Give precise, practical object-location guidance for a blind or low-vision user.",
      "Use one or two concise plain-language sentences.",
      "Identify the target, its broad area in the image, the surface that actually supports it, and one or two visible nearby landmarks when available.",
      "Distinguish physical support (on), proximity (next to), containment (inside), and depth (in front of or behind). Never say the target is on a landmark unless that landmark physically supports it.",
      "Include a distinguishing visual detail when several similar objects are visible.",
      "If the target or relationship is uncertain, say so instead of guessing.",
      "Do not return JSON, code fences, bounding boxes, or coordinates.",
      `User question: ${input.prompt}`,
    ].join("\n");
    const response = await this.client.models.generateContent({
      model,
      contents: [{
        role: "user",
        parts: [
          { text: prompt },
          { inlineData: { mimeType: input.mimeType, data: input.imageBase64 } },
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
}
