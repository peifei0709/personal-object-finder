import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const source = "D:/网易uu远程/GameViewer/Download";
const directory = join(process.cwd(), "results", "final-image-tests");
const reportName = (await readdir(directory)).filter((name) => name.startsWith("gemini-location-") && name.endsWith(".json")).sort().at(-1);
const report = JSON.parse(await readFile(join(directory, reportName), "utf8"));
const tiles = [];
for (const [index, test] of report.tests.entries()) {
  const image = sharp(join(source, test.file));
  const meta = await image.metadata();
  const box = test.result?.box;
  const status = test.result?.status ?? "error";
  const svg = `<svg width="${meta.width}" height="${meta.height}">
    ${Array.isArray(box) ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2] - box[0]}" height="${box[3] - box[1]}" fill="none" stroke="#00d45a" stroke-width="18"/>` : ""}
    <rect width="${meta.width}" height="105" fill="rgba(0,0,0,.72)"/>
    <text x="28" y="70" fill="white" font-size="46" font-family="Arial">${index + 1}. ${test.object} | ${status}</text>
  </svg>`;
  const annotated = await image.composite([{ input: Buffer.from(svg) }]).jpeg().toBuffer();
  await sharp(annotated).jpeg({ quality: 88 }).toFile(join(directory, `gemini-${String(index + 1).padStart(2, "0")}.jpg`));
  const tile = await sharp(annotated).resize(560, 420, { fit: "contain", background: "#eee" }).jpeg().toBuffer();
  tiles.push({ input: tile, left: index % 2 * 560, top: Math.floor(index / 2) * 420 });
}
const output = join(directory, "gemini-location-contact-sheet.jpg");
await sharp({ create: { width: 1120, height: 2100, channels: 3, background: "#eee" } }).composite(tiles).jpeg({ quality: 90 }).toFile(output);
console.log(output);
