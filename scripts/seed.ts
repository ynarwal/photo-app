import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { SEED_HOST, buildSeed, type PhotoShape } from "./seed-data.ts";

const OUT_DIR = ".wrangler/seed";
const SITE = process.env.SITE ?? "http://localhost:8787";
const SIZES: Record<PhotoShape, [number, number]> = { landscape: [1200, 900], portrait: [900, 1200], square: [1080, 1080] };
const THUMB_LONG_EDGE = 400;
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function isDigitPixel(label: string, x: number, y: number, width: number, height: number): boolean {
  const cell = Math.floor(Math.min(width / (label.length * 4 + 1), height / 7));
  const left = Math.floor((width - cell * (label.length * 4 - 1)) / 2);
  const top = Math.floor((height - cell * 5) / 2);
  const col = Math.floor((x - left) / cell);
  const row = Math.floor((y - top) / cell);
  const isInside = x >= left && y >= top && row < 5 && col < label.length * 4;
  if (!isInside || col % 4 === 3) return false;
  return DIGITS[Number(label[Math.floor(col / 4)])]![row * 3 + (col % 4)] === "1";
}

function png(width: number, height: number, hue: number, label: string): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    const [r, g, b] = hslToRgb((hue + (y / height) * 60) % 360, 0.55, 0.35 + (y / height) * 0.25);
    for (let x = 0; x < width; x++) {
      const at = rowStart + 1 + x * 3;
      const isText = isDigitPixel(label, x, y, width, height);
      raw[at] = isText ? 255 : r;
      raw[at + 1] = isText ? 255 : g;
      raw[at + 2] = isText ? 255 : b;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function wrangler(args: string[]): void {
  execFileSync("npx", ["wrangler", ...args], { stdio: ["ignore", "ignore", "inherit"] });
}

const loginToken = randomBytes(32).toString("hex");
const seed = buildSeed(Date.now(), createHash("sha256").update(loginToken).digest("hex"));

mkdirSync(join(OUT_DIR, "photos"), { recursive: true });
writeFileSync(join(OUT_DIR, "seed.sql"), seed.sql);
const objects = seed.photos.flatMap((photo) => {
  const [width, height] = SIZES[photo.shape];
  const scale = THUMB_LONG_EDGE / Math.max(width, height);
  const name = photo.key.replaceAll("/", "_");
  const original = join(OUT_DIR, "photos", `${name}_original.png`);
  const thumb = join(OUT_DIR, "photos", `${name}_thumb.png`);
  writeFileSync(original, png(width, height, photo.hue, String(photo.number)));
  writeFileSync(thumb, png(Math.round(width * scale), Math.round(height * scale), photo.hue, String(photo.number)));
  return [
    { key: `${photo.key}/original`, file: original },
    { key: `${photo.key}/thumb`, file: thumb },
  ];
});
writeFileSync(join(OUT_DIR, "objects.json"), JSON.stringify(objects));

console.log(`Applying migrations and loading ${seed.photos.length} photos into local D1 and R2...`);
wrangler(["d1", "migrations", "apply", "photo-app", "--local"]);
wrangler(["d1", "execute", "photo-app", "--local", "--file", join(OUT_DIR, "seed.sql")]);
wrangler(["r2", "bulk", "put", "photo-app-photos", "--local", "--force", "--content-type", "image/png", "--filename", join(OUT_DIR, "objects.json")]);

console.log(`\nStart the app with npm run dev, then open:\n`);
for (const event of seed.events) console.log(`  ${event.name}\n    ${SITE}${event.guestPath}`);
console.log(`\nSign in as host ${SEED_HOST} (one use, valid for an hour):\n  ${SITE}/login/verify?token=${loginToken}`);
