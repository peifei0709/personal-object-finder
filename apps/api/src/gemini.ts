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
  referenceImages?: { data: string; mimeType: "image/jpeg" | "image/png" | "image/webp" }[];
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
  private async referenceParts(input: GeminiInput) {
    const references = input.referenceImages?.length ? input.referenceImages :
      input.referenceImageBase64 && input.referenceMimeType ? [{ data: input.referenceImageBase64, mimeType: input.referenceMimeType }] : [];
    if (references.length > 5) throw new Error("At most five reference images are supported");
    return (await Promise.all(references.map(async (reference, index) => [
      { text: `Registered object, reference view ${index + 1} of ${references.length}:` },
      { inlineData: { mimeType: "image/jpeg", data: (await sharp(Buffer.from(reference.data, "base64")).autoOrient().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()).toString("base64") } },
    ]))).flat();
  }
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
    imageBase64 = (await sharp(Buffer.from(input.imageBase64, "base64"))
      .autoOrient()
      .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer()).toString("base64");
    mimeType = "image/jpeg";
    const referenceParts = await this.referenceParts(input);
    const hasReference = referenceParts.length > 0;
    const prompt = input.guidanceStyle === "detailed"
      ? [
          "Help a blind or low-vision user locate the target object selected by the detector.",
          ...(input.box ? [`The detector's candidate pixel box is [left, top, right, bottom] = [${input.box.join(", ")}]. Focus on that region.`] : []),
          ...(hasReference ? [
            "All registered reference views show the same physical object from different angles. Compare all views with the current scene; a match to one view is sufficient. The reference views are not additional target objects.",
            "Set verification to mismatch if the candidate is not the same registered object; otherwise set it to match. Follow the JSON format below.",
          ] : []),
          "Give one or two short sentences, going from the broad location to the exact location: first name the visible supporting surface or container, then describe the target relative to one or two nearby visible landmarks. Example: 'The bottle is on the table, in front of the laptop and beside the mug.'",
          "Describe only the object inside the detector's candidate box; do not silently choose another similar object elsewhere in the scene.",
          "Use practical directions such as next to, in front of, behind, or between. Center of the image alone is not useful guidance. Only name surfaces and landmarks actually visible in the scene; do not infer a room from an object type.",
          "If a relationship is uncertain, omit it instead of guessing.",
          "Return JSON only with this shape: {\"verification\":\"match\",\"box_2d\":[ymin,xmin,ymax,xmax],\"guidance\":\"one or two short location sentences\"}.",
          "box_2d must tightly enclose the exact registered object using integer coordinates from 0 to 1000.",
          "If the registered object is not present, return {\"verification\":\"mismatch\",\"box_2d\":null,\"guidance\":\"one short reason\"}.",
          `User question: ${input.prompt}`,
        ].join("\n")
      : [
          "Help a blind or low-vision user locate the target object selected by the detector.",
          "Reply with exactly one short sentence naming the target and its broad area in the image.",
          "If the target or relationship is uncertain, say so instead of guessing.",
          "Do not return JSON, code fences, bounding boxes, or coordinates.",
          `User question: ${input.prompt}`,
        ].join("\n");
    const imageParts = hasReference
      ? [
          ...referenceParts,
          { text: "Current scene containing the detector's candidate object:" },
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
        ...(input.guidanceStyle === "detailed" ? { responseMimeType: "application/json" } : {}),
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
    const referenceParts = await this.referenceParts(input);
    if (!referenceParts.length) return null;
    const scene = sharp(Buffer.from(input.imageBase64, "base64"));
    const metadata = await scene.metadata();
    const width = metadata.width ?? 1;
    const height = metadata.height ?? 1;
    const sceneBase64 = (await scene
      .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer()).toString("base64");
    const response = await this.client.models.generateContent({
      model: this.baseModel,
      contents: [{
        role: "user",
        parts: [
          {
            text: [
              "Find the exact registered object in the current scene.",
              "All reference images are different views of one physical object. Compare all views; matching one view is sufficient.",
              "The object may be rotated, partly hidden, or showing its back.",
              "Return JSON only: {\"found\":true,\"box_2d\":[ymin,xmin,ymax,xmax],\"confidence\":0.0}.",
              "Coordinates must be integers from 0 to 1000. If it is not visible, return {\"found\":false}.",
              `Object information: ${input.prompt}`,
            ].join("\n"),
          },
          ...referenceParts,
          { text: "Current scene:" },
          { inlineData: { mimeType: "image/jpeg", data: sceneBase64 } },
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
