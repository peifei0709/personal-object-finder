import type { RegisteredObject, RetrievalResult } from "./types.js";

const STOP_WORDS = new Set([
  "a", "an", "and", "find", "for", "i", "in", "is", "it", "me", "my",
  "of", "please", "the", "to", "use", "used", "where", "with",
]);

function tokens(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function retrieveObjects(
  query: string,
  objects: RegisteredObject[],
  limit = 3,
): RetrievalResult[] {
  const queryTokens = [...new Set(tokens(query))];
  if (queryTokens.length === 0) return [];

  return objects
    .map((object) => {
      const weightedFields: Array<[string | undefined, number]> = [
        [object.name, 4],
        [object.category, 3],
        [object.context, 2],
        [object.description, 1],
      ];
      const matchedTerms = new Set<string>();
      let weightedMatches = 0;

      for (const [field, weight] of weightedFields) {
        const fieldTokens = new Set(tokens(field ?? ""));
        for (const token of queryTokens) {
          if (fieldTokens.has(token)) {
            matchedTerms.add(token);
            weightedMatches += weight;
          }
        }
      }

      const coverage = matchedTerms.size / queryTokens.length;
      const score = weightedMatches === 0 ? 0 : coverage + weightedMatches / 20;
      return { object, score, matchedTerms: [...matchedTerms] };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

export function needsClarification(results: RetrievalResult[]): boolean {
  if (results.length < 2) return false;
  return results[0].score - results[1].score < 0.35;
}

