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
      "Answer the user's object-location question in one short plain-language sentence.",
      "Describe the target relative to a visible nearby object when possible.",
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
