import { expect, it } from "vitest";
import { attachmentHeader, downloadName, slug } from "../src/core/photos";

const RUNS = 3000;
const SEED = 1105;
const ID = "3f9a01bc-aaaa-bbbb-cccc-dddddddddddd";
const CONTENT_TYPES = ["image/jpeg", "image/png", "image/heic", "image/webp", "text/html"];

// Code points, so no invisible or bidi character sits raw in this file.
const SPECIAL_PIECES = [
  [0x0d], [0x0a], [0x09], [0x00], [0x7f], [0x1b], [0x85], [0x2028], [0x2029], [0x200b], [0x200e], [0x202e], [0xfeff],
  [0xe9], [0x65, 0x301], [0x308], [0x338], [0xdf], [0x130], [0xfb01], [0x3a9],
  [0x7530, 0x4e2d], [0x3055, 0x3093], [0xacb0, 0xd63c, 0xc2dd], [0x5e9, 0x5dc, 0x5d5, 0x5dd], [0x645, 0x631, 0x62d, 0x628, 0x627], [0x5d0, 0x5b8],
  [0x1f600], [0x1f469, 0x200d, 0x2764, 0xfe0f, 0x200d, 0x1f468], [0x1f1ec, 0x1f1e7], [0x1f44d, 0x1f3fd],
].map((codes) => String.fromCodePoint(...codes));
const LONE_SURROGATES = [String.fromCharCode(0xd800), String.fromCharCode(0xdfff)];
const ASCII_PIECES = ["a", "Z", "0", "9", " ", ".", "-", "_", "\"", "'", "\\", ";", ",", "=", "%", "*", "(", ")", "/", ":", "&"];
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd);
const PIECES = [...ASCII_PIECES, ...SPECIAL_PIECES, ...LONE_SURROGATES];

// Mulberry32: a tiny seeded generator, so a failure can be replayed from its seed.
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomName(random: () => number): string {
  const isVeryLong = random() < 0.05;
  const length = isVeryLong ? 200 + Math.floor(random() * 2000) : Math.floor(random() * 30);
  let name = "";
  for (let i = 0; i < length; i++) {
    const useRawCodePoint = random() < 0.3;
    if (useRawCodePoint) name += String.fromCodePoint(Math.floor(random() * 0x110000));
    else name += PIECES[Math.floor(random() * PIECES.length)];
  }
  return name;
}

function checkHeader(filename: string): string | null {
  let header = "";
  try {
    header = attachmentHeader(filename);
  } catch (error) {
    return `attachmentHeader threw ${String(error)}`;
  }
  if (/[\x00-\x1f\x7f]/.test(header)) return "header has a control character";
  const match = /^attachment; filename="([^"\\]*)"; filename\*=UTF-8''(.*)$/.exec(header);
  if (!match) return "header does not have the expected shape";
  const encoded = match[2] ?? "";
  if (!/^(?:[A-Za-z0-9!#$&+\-.^_`|~]|%[0-9A-F]{2})*$/.test(encoded)) return "filename* has a character RFC 5987 does not allow";
  const wellFormed = filename.replace(/\p{Cs}/gu, REPLACEMENT_CHARACTER);
  if (decodeURIComponent(encoded) !== wellFormed) return "filename* does not decode back to the name";
  return null;
}

it("builds a safe Content-Disposition header from any event name", () => {
  const random = generator(SEED);
  for (let run = 0; run < RUNS; run++) {
    const name = randomName(random);
    const contentType = CONTENT_TYPES[Math.floor(random() * CONTENT_TYPES.length)] ?? "image/jpeg";
    const filenames = [name, downloadName(name, ID, contentType), `${slug(name, "event")}.zip`];
    for (const filename of filenames) {
      const problem = checkHeader(filename);
      if (problem) expect.fail(`${problem}\nseed ${SEED}, run ${run}\ninput ${JSON.stringify(name)}\nfilename ${JSON.stringify(filename)}`);
    }
  }
});

it("keeps slugs to letters, digits and single inner hyphens", () => {
  const random = generator(SEED + 1);
  for (let run = 0; run < RUNS; run++) {
    const name = randomName(random);
    const result = slug(name, "event");
    const isClean = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(result);
    const isShort = [...result].length <= 40;
    if (!isClean || !isShort) expect.fail(`bad slug ${JSON.stringify(result)}\nseed ${SEED + 1}, run ${run}\ninput ${JSON.stringify(name)}`);
  }
});
