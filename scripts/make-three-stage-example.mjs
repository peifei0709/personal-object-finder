import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const scene = join(root, "results", "drive-eval-input", "water_scene_01.JPG");
const debug = JSON.parse(await readFile("E:/2026Fall/CS663/personal-object-finder-models/results/local-three-stage-water.json", "utf8"));
const drive = JSON.parse(await readFile(join(root, "results", "drive-eval", "drive-eval-20261201013621.json"), "utf8"));
const gemini = drive.tests.find((test) => test.key === "water" && test.file === "water_scene_01.JPG");
const metadata = await sharp(scene).metadata();
const width = metadata.width;
const height = metadata.height;
const output = join(root, "results", "three-stage-example");
await mkdir(output, { recursive: true });

const esc = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const rect = (box, stroke, label) => {
  const [left, top, right, bottom] = box;
  return `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="none" stroke="${stroke}" stroke-width="16"/><text x="${left + 12}" y="${Math.max(42, top + 42)}" fill="${stroke}" font-size="38" font-family="Arial">${esc(label)}</text>`;
};
const header = (title) => `<rect x="0" y="0" width="${width}" height="105" fill="rgba(0,0,0,0.76)"/><text x="28" y="70" fill="white" font-size="48" font-family="Arial">${esc(title)}</text>`;

const dino = [...debug.debugCandidates].sort((a, b) => b.confidence - a.confidence).slice(0, 5);
const dinoSvg = `<svg width="${width}" height="${height}">${dino.map((candidate, index) => rect(candidate.box, "#ff9f1c", `candidate ${index + 1} (${candidate.confidence.toFixed(2)})`)).join("")}${header("1. Grounding DINO candidates")}</svg>`;
const selected = debug.box;
const selectedScore = debug.debugScores[debug.debugSelectedIndex];
const mobileSvg = `<svg width="${width}" height="${height}">${rect(selected, "#2563eb", `MobileNetV3 selected (${selectedScore.toFixed(2)})`)}${header("2. MobileNetV3 match")}</svg>`;
const finalBox = gemini?.result?.box;
const geminiSvg = `<svg width="${width}" height="${height}">${(finalBox ? rect(finalBox, "#16a34a", "Gemini final box") : "")}${header("3. Gemini final check")}</svg>`;

await sharp(scene).composite([{ input: Buffer.from(dinoSvg) }]).jpeg({ quality: 90 }).toFile(join(output, "01-grounding-dino-candidates.jpg"));
await sharp(scene).composite([{ input: Buffer.from(mobileSvg) }]).jpeg({ quality: 90 }).toFile(join(output, "02-mobilenetv3-selected.jpg"));
await sharp(scene).composite([{ input: Buffer.from(geminiSvg) }]).jpeg({ quality: 90 }).toFile(join(output, "03-gemini-final.jpg"));
console.log(output);
