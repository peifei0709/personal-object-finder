import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const source = "D:/网易uu远程/GameViewer/Download";
const resultDirectory = join(process.cwd(), "results", "final-image-tests");
const files = (await readdir(resultDirectory)).filter((name) => name.endsWith(".json")).sort();
const report = JSON.parse(await readFile(join(resultDirectory, files.at(-1)), "utf8"));
const tiles = [];

for (const [index, test] of report.tests.entries()) {
  const input = join(source, test.file);
  const image = sharp(input);
  const metadata = await image.metadata();
  const box = test.vision?.box;
  const label = `${index + 1}. ${test.object} | ${test.file}`;
  const overlay = `
    <svg width="${metadata.width}" height="${metadata.height}">
      ${Array.isArray(box) ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2] - box[0]}" height="${box[3] - box[1]}" fill="none" stroke="#ff2020" stroke-width="18"/>` : ""}
      <rect x="0" y="0" width="${metadata.width}" height="105" fill="rgba(0,0,0,0.72)"/>
      <text x="28" y="70" fill="white" font-size="46" font-family="Arial">${label.replaceAll("&", "&amp;")}</text>
    </svg>`;
  const annotated = join(resultDirectory, `${String(index + 1).padStart(2, "0")}-${test.file.replaceAll(" ", "-").replace(/[()]/g, "")}`);
  await image.composite([{ input: Buffer.from(overlay) }]).jpeg({ quality: 88 }).toFile(annotated);
  const tile = await sharp(annotated).resize(560, 420, { fit: "contain", background: "#eeeeee" }).toBuffer();
  tiles.push({ input: tile, left: (index % 2) * 560, top: Math.floor(index / 2) * 420 });
}

const sheet = join(resultDirectory, "final-image-tests-contact-sheet.jpg");
await sharp({ create: { width: 1120, height: 2100, channels: 3, background: "#eeeeee" } })
  .composite(tiles)
  .jpeg({ quality: 90 })
  .toFile(sheet);
await writeFile(join(resultDirectory, "latest-run.txt"), `${files.at(-1)}\n`, "utf8");
console.log(sheet);
