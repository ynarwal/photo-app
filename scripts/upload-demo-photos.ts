// Usage: node scripts/upload-demo-photos.ts <folder> [--local]
//
// Uploads real photographs for the sample event and landing page to demo/<sample id>/ in R2.
// Only use photos you have the right to publish: your own, or CC0.
//
// The folder holds JPEGs sorted by name, matching the order of SAMPLE_PHOTOS in src/demo-photos.tsx.
// Either provide 01.jpg, 02.jpg, ... and the script makes the sizes with macOS's `sips`,
// or provide pre-sized 01-thumb.jpg and 01-display.jpg next to 01.jpg.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Node can't load .tsx files, so read the ids out of the source.
const DEMO_SOURCE = readFileSync(join(import.meta.dirname, "../src/demo-photos.tsx"), "utf8");
const SAMPLE_PHOTOS = [...DEMO_SOURCE.matchAll(/^ {2}\{ id: sampleId\((\d+)\),/gm)].map((m) => ({
  id: `00000000-0000-4000-8000-${m[1]!.padStart(12, "0")}`,
}));

const THUMB_SIZE = 400;
const DISPLAY_SIZE = 1600;
const BUCKET = "photo-app-photos";

const folder = process.argv[2];
const isLocal = process.argv.includes("--local");
if (!folder || !existsSync(folder)) {
  console.error("Usage: node scripts/upload-demo-photos.ts <folder> [--local]");
  console.error("The photos must be ones you have the right to publish (your own, or CC0).");
  process.exit(1);
}

const originals = readdirSync(folder)
  .filter((name) => /\.jpe?g$/i.test(name) && !/-(thumb|display)\.jpe?g$/i.test(name))
  .sort();
if (originals.length !== SAMPLE_PHOTOS.length) {
  console.error(`Expected ${SAMPLE_PHOTOS.length} JPEGs (one per sample photo), found ${originals.length}.`);
  process.exit(1);
}

function resized(source: string, size: number, out: string): string {
  execFileSync("sips", ["-Z", String(size), "-s", "format", "jpeg", source, "--out", out], { stdio: "ignore" });
  return out;
}

function put(key: string, file: string): void {
  const where = isLocal ? ["--local"] : ["--remote"];
  execFileSync("npx", ["wrangler", "r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", "image/jpeg", ...where], { stdio: ["ignore", "ignore", "inherit"] });
}

const work = mkdtempSync(join(tmpdir(), "demo-photos-"));
originals.forEach((name, i) => {
  const id = SAMPLE_PHOTOS[i]!.id;
  const original = join(folder, name);
  const base = join(folder, name.replace(/\.jpe?g$/i, ""));
  const preThumb = `${base}-thumb.jpg`;
  const preDisplay = `${base}-display.jpg`;
  const thumb = existsSync(preThumb) ? preThumb : resized(original, THUMB_SIZE, join(work, `${i}-thumb.jpg`));
  const display = existsSync(preDisplay) ? preDisplay : resized(original, DISPLAY_SIZE, join(work, `${i}-display.jpg`));
  put(`demo/${id}/thumb`, thumb);
  put(`demo/${id}/display`, display);
  put(`demo/${id}/original`, original);
  console.log(`Uploaded ${name} as demo/${id}`);
});
