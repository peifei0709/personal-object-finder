import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, join } from "node:path";

const api = process.env.OBJECT_FINDER_API ?? "https://cs663-gemini-service-847271842583.us-central1.run.app";
const source = "D:/网易uu远程/GameViewer/Download";
const outputDirectory = join(process.cwd(), "results", "final-image-tests");

function imageUri(name) {
  return readFile(join(source, name)).then((data) => `data:image/jpeg;base64,${data.toString("base64")}`);
}

async function request(path, body, token) {
  const started = Date.now();
  const response = await fetch(`${api}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${JSON.stringify(result)}`);
  return { result, elapsedMs: Date.now() - started };
}

const runId = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
const auth = await request("/auth/register", {
  username: `final_eval_${runId}`,
  password: `ClassProject-${runId}`,
});
const token = auth.result.token;

const registrations = [
  {
    key: "shampoo",
    name: "Shampoo",
    description: "White Dove shampoo bottle with a blue cap and blue Dove label",
    references: ["IMG_9875.jpeg", "IMG_9876.jpeg"],
  },
  {
    key: "hand-wash",
    name: "Hand wash",
    description: "Green L'Occitane liquid hand wash bottle with a black pump",
    references: ["Hand wash.jpeg"],
  },
  {
    key: "brush-cleanser",
    name: "Brush cleanser",
    description: "Black Bobbi Brown conditioning brush cleanser tube",
    references: ["Brush cleanser.jpeg"],
  },
];

const objects = {};
for (const item of registrations) {
  const referenceImageUris = await Promise.all(item.references.map(imageUri));
  const created = await request("/objects", {
    name: item.name,
    description: item.description,
    category: "personal care",
    context: "Final Project 2 evaluation",
    referenceImageUris,
  }, token);
  objects[item.key] = created.result.object;
}

const cases = [
  ["shampoo", "Shampoo.jpeg", true],
  ["shampoo", "Shampoo (2).jpeg", true],
  ["shampoo", "Shampoo (3).jpeg", true],
  ["hand-wash", "Hand wash (2).jpeg", true],
  ["hand-wash", "Hand wash (3).jpeg", true],
  ["hand-wash", "Hand wash (4).jpeg", true],
  ["brush-cleanser", "Brush cleanser (2).jpeg", true],
  ["brush-cleanser", "Brush cleanser (3).jpeg", true],
  ["brush-cleanser", "Brush cleanser (4).jpeg", true],
  ["shampoo", "IMG_9897.jpeg", false],
];

const tests = [];
for (const [key, file, expectedPresent] of cases) {
  const object = objects[key];
  const uri = await imageUri(file);
  const record = { file, object: object.name, expectedPresent };
  try {
    const vision = await request("/search/frame", { objectId: object.id, imageUri: uri }, token);
    Object.assign(record, { vision: vision.result, visionElapsedMs: vision.elapsedMs });
    if (vision.result.status === "matched" && Array.isArray(vision.result.box)) {
      const guidance = await request("/search/guidance", {
        objectId: object.id,
        imageUri: uri,
        box: vision.result.box,
      }, token);
      Object.assign(record, { guidance: guidance.result, guidanceElapsedMs: guidance.elapsedMs });
    } else {
      const fallback = await request("/search/locate", { objectId: object.id, imageUri: uri }, token);
      Object.assign(record, { fallback: fallback.result, fallbackElapsedMs: fallback.elapsedMs });
    }
  } catch (error) {
    record.error = error instanceof Error ? error.message : String(error);
  }
  tests.push(record);
  const finalStatus = record.guidance ? "matched" : record.fallback?.status ?? record.vision?.status ?? "error";
  console.log(`${tests.length}/10 ${basename(file)}: ${finalStatus}`);
}

const report = {
  runAt: new Date().toISOString(),
  api,
  testCount: tests.length,
  registrations: registrations.map(({ references, ...item }) => ({ ...item, references })),
  tests,
};
await mkdir(outputDirectory, { recursive: true });
const output = join(outputDirectory, `final-image-tests-${runId}.json`);
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Saved ${output}`);
