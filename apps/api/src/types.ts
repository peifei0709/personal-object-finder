export type RegisteredObject = {
  id: string;
  name: string;
  description: string;
  category?: string;
  context?: string;
  referenceImageUri?: string;
  createdAt: string;
};

export type RetrievalResult = {
  object: RegisteredObject;
  score: number;
  matchedTerms: string[];
};

