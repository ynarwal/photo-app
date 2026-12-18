// Usage: node scripts/upload-demo-photos.ts <folder> [--local]
//
// Uploads real photographs for the sample event and landing page to demo/<sample id>/ in R2.
// Only use photos you have the right to publish: your own, or CC0.
//
// The folder has one folder per kind of event (wedding, birthday, trip, work), each holding 01.jpg, 02.jpg, ...
// in the order of that kind's photos in src/features/demo/sample-kinds.ts. Kinds without a folder are skipped.
// The script makes the sizes with macOS's `sips`, or uses 01-thumb.jpg and 01-display.jpg when they are there.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SAMPLE_KINDS, SAMPLES } from "../src/features/demo/sample-kinds.ts";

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

function originalsIn(kindFolder: string): string[] {
  return readdirSync(kindFolder)
    .filter((name) => /\.jpe?g$/i.test(name) && !/-(thumb|display)\.jpe?g$/i.test(name))
    .sort();
}

const uploads = SAMPLE_KINDS.map((kind) => ({ photos: SAMPLES[kind].photos, kindFolder: join(folder, kind) }))
  .filter(({ kindFolder }) => existsSync(kindFolder))
  .map((upload) => ({ ...upload, originals: originalsIn(upload.kindFolder) }));
if (uploads.length === 0) {
  console.error(`Expected a folder named ${SAMPLE_KINDS.join(", ")} in ${folder}.`);
  process.exit(1);
}
for (const { photos, kindFolder, originals } of uploads) {
  if (originals.length === photos.length) continue;
  console.error(`Expected ${photos.length} JPEGs in ${kindFolder} (one per sample photo), found ${originals.length}.`);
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
for (const { photos, kindFolder, originals } of uploads) {
  originals.forEach((name, i) => {
    const id = photos[i]!.id;
    const original = join(kindFolder, name);
    const base = join(kindFolder, name.replace(/\.jpe?g$/i, ""));
    const preThumb = `${base}-thumb.jpg`;
    const preDisplay = `${base}-display.jpg`;
    const thumb = existsSync(preThumb) ? preThumb : resized(original, THUMB_SIZE, join(work, `${id}-thumb.jpg`));
    const display = existsSync(preDisplay) ? preDisplay : resized(original, DISPLAY_SIZE, join(work, `${id}-display.jpg`));
    put(`demo/${id}/thumb`, thumb);
    put(`demo/${id}/display`, display);
    put(`demo/${id}/original`, original);
    console.log(`Uploaded ${original} as demo/${id}`);
  });
}
