import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const api = process.env.OBJECT_FINDER_API ?? "https://cs663-gemini-service-847271842583.us-central1.run.app";
const source = "D:/网易uu远程/GameViewer/Download";
const outputDirectory = join(process.cwd(), "results", "final-image-tests");

const imageUri = async (name) => `data:image/jpeg;base64,${(await readFile(join(source, name))).toString("base64")}`;
async function post(path, body, token) {
  const started = Date.now();
  const response = await fetch(`${api}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${response.status}: ${JSON.stringify(result)}`);
  return { ...result, elapsedMs: Date.now() - started };
}

const id = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
const auth = await post("/auth/register", { username: `gemini_eval_${id}`, password: `ClassProject-${id}` });
const registrations = [
  ["shampoo", "Shampoo", "White Dove shampoo bottle with a blue cap and blue Dove label", ["IMG_9875.jpeg", "IMG_9876.jpeg"]],
  ["hand-wash", "Hand wash", "Green L'Occitane liquid hand wash bottle with a black pump", ["Hand wash.jpeg"]],
  ["brush-cleanser", "Brush cleanser", "Black Bobbi Brown conditioning brush cleanser tube", ["Brush cleanser.jpeg"]],
];
const objects = {};
for (const [key, name, description, refs] of registrations) {
  const created = await post("/objects", {
    name,
    description,
    referenceImageUris: await Promise.all(refs.map(imageUri)),
  }, auth.token);
  objects[key] = created.object;
}

const cases = [
  ["shampoo", "Shampoo.jpeg", true], ["shampoo", "Shampoo (2).jpeg", true],
  ["shampoo", "Shampoo (3).jpeg", true], ["hand-wash", "Hand wash (2).jpeg", true],
  ["hand-wash", "Hand wash (3).jpeg", true], ["hand-wash", "Hand wash (4).jpeg", true],
  ["brush-cleanser", "Brush cleanser (2).jpeg", true], ["brush-cleanser", "Brush cleanser (3).jpeg", true],
  ["brush-cleanser", "Brush cleanser (4).jpeg", true], ["shampoo", "IMG_9897.jpeg", false],
];
const tests = [];
for (const [key, file, expectedPresent] of cases) {
  const record = { file, object: objects[key].name, expectedPresent };
  try {
    record.result = await post("/search/locate", { objectId: objects[key].id, imageUri: await imageUri(file) }, auth.token);
  } catch (error) {
    record.error = error instanceof Error ? error.message : String(error);
  }
  tests.push(record);
  console.log(`${tests.length}/10 ${file}: ${record.result?.status ?? "error"}`);
}
await mkdir(outputDirectory, { recursive: true });
const output = join(outputDirectory, `gemini-location-${id}.json`);
await writeFile(output, `${JSON.stringify({ runAt: new Date().toISOString(), tests }, null, 2)}\n`);
console.log(`Saved ${output}`);
