export type RegisteredObject = {
  id: string;
  ownerId?: string;
  name: string;
  description: string;
  category?: string;
  context?: string;
  referenceImageUris?: string[];
  /** Legacy first reference image retained for backward compatibility. */
  referenceImageUri?: string;
  createdAt: string;
};

export type RetrievalResult = {
  object: RegisteredObject;
  score: number;
  matchedTerms: string[];
};

