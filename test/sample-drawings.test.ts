import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SAMPLES, SAMPLE_KINDS } from "../src/features/demo";
import { samplePhotoSvg } from "../src/features/demo/sample-photos";

const PHOTOS = SAMPLE_KINDS.flatMap((kind) => SAMPLES[kind].photos);
const RATIOS = { wide: 16 / 9, landscape: 4 / 3, portrait: 3 / 4 };

function get(path: string) {
  return exports.default.fetch(`https://example.com${path}`);
}

function hrefs(svg: string): string[] {
  return [...svg.matchAll(/url\(#([a-z]+)\)/g)].map((match) => match[1]!);
}

describe("the drawn sample photos", () => {
  it("come out in the shape each photo asks for", () => {
    for (const photo of PHOTOS) {
      const [, width, height] = /^<svg [^>]*width="(\d+)" height="(\d+)"/.exec(samplePhotoSvg(photo)) ?? [];
      expect(Number(width) / Number(height), photo.id).toBeCloseTo(RATIOS[photo.shape], 1);
    }
  });

  it("have no broken numbers, missing colours or missing gradients", () => {
    for (const photo of PHOTOS) {
      const svg = samplePhotoSvg(photo);
      expect(svg, photo.id).not.toMatch(/NaN|undefined|Infinity/);
      for (const name of hrefs(svg)) expect(svg, `${photo.id} ${name}`).toContain(`id="${name}"`);
    }
  });

  it("show no web address, so a picture never asks another site for anything", () => {
    for (const photo of PHOTOS) expect(samplePhotoSvg(photo).replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|<script|<image/);
  });
});

describe("the landing page's backgrounds", () => {
  it("are drawings anyone can load, and an unknown one is not found", async () => {
    for (const name of ["table", "party", "confetti", "guestbook", "wrapping", "ribbon", "bow"]) {
      const scene = await get(`/e/demo/scenes/${name}.svg`);
      expect(scene.status, name).toBe(200);
      expect(scene.headers.get("content-type"), name).toBe("image/svg+xml");
      const svg = await scene.text();
      expect(svg, name).not.toMatch(/NaN|undefined/);
      for (const used of hrefs(svg)) expect(svg, `${name} ${used}`).toContain(`id="${used}"`);
    }
    for (const path of ["/e/demo/scenes/other.svg", "/e/demo/scenes/table", "/e/demo/scenes/constructor.svg"]) expect((await get(path)).status, path).toBe(404);
  });
});
