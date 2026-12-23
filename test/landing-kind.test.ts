import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/core/html";
import { KIND_PATHS, SAMPLES, SAMPLE_KINDS, isInSample, photoAt, type SampleKind } from "../src/features/demo";
import { landingSample } from "../src/pages/landing-demo";

async function open(kind: SampleKind): Promise<string> {
  const page = await (await exports.default.fetch(`https://example.com${KIND_PATHS[kind]}`)).text();
  // The fan shows a pack of different events, so its cards are of several kinds.
  return page.replace(/<template id="landing-samples">.*?<\/template>/s, "").replace(/<div class="pack-fan".*?<\/div>/s, "");
}

describe("the chosen kind of event all the way down the landing page", () => {
  it("shows only that event's photos, name and links, before any script runs", async () => {
    for (const kind of SAMPLE_KINDS) {
      const page = await open(kind);
      const base = kind === "wedding" ? "/e/demo/photos/" : `/e/demo/${kind}/photos/`;
      const photos = [...page.matchAll(/src="(\/e\/[^"]+)"/g)].map((match) => match[1]!).filter((address) => !address.startsWith("/e/demo/scenes/"));
      expect(photos.length).toBeGreaterThan(50);
      for (const photo of photos) expect(photo.startsWith(base), photo).toBe(true);
      for (const other of SAMPLE_KINDS.filter((name) => name !== kind)) expect(page, kind).not.toContain(escapeHtml(SAMPLES[other].name));
      const links = [...page.matchAll(/href="(\/demo[^"]*)"/g)].map((match) => match[1]);
      expect(links.length).toBeGreaterThanOrEqual(7);
      expect(new Set(links)).toEqual(new Set([landingSample(kind).demo]));
      expect(page).toContain(`data-say="link">localhost:8787${landingSample(kind).demo}</b>`);
    }
  });

  it("takes every marked word from the sample the browser gets, so a change of kind leaves none behind", async () => {
    for (const kind of SAMPLE_KINDS) {
      const { words } = landingSample(kind);
      const said = [...(await open(kind)).matchAll(/data-say="([\w-]+)">([^<]*)</g)].map((match) => [match[1]!, match[2]!]);
      expect(new Set(said.map(([key]) => key))).toEqual(new Set(Object.keys(words)));
      for (const [key, text] of said) expect(text, `${kind} ${key}`).toBe(escapeHtml(words[key!]!));
    }
  });

  it("gives no kind of event a colour of its own", async () => {
    expect(await open("trip")).not.toContain("--wrapper-cobalt");
  });

  it("has ten different guests at the door for each kind, none of them just looking", () => {
    for (const kind of SAMPLE_KINDS) {
      const { firstTen, lookers } = SAMPLES[kind];
      expect(new Set(firstTen).size).toBe(10);
      for (const looker of lookers) expect(firstTen).not.toContain(looker);
    }
    expect(landingSample("work").words.lookers).toBe("Finance, Reception and the boss are just looking. They don’t count.");
  });
});

describe("a place in a sample", () => {
  const two = { photos: [{ src: "/a", guest: "A" }, { src: "/b", guest: "B" }], spots: { library: [1], wall: [1, 5], screen: [], closeUp: [], present: [] } };

  it("starts again from the first photo when a kind has fewer, and says so", () => {
    expect(photoAt(two, "1/thumb")).toBe("/b/thumb");
    expect(photoAt(two, "2/display")).toBe("/a/display");
    expect(isInSample(two, "1")).toBe(true);
    expect(isInSample(two, "2")).toBe(false);
  });

  it("follows a named spot to the photo this kind keeps there", () => {
    expect(photoAt(two, "library.0/thumb")).toBe("/b/thumb");
    expect(isInSample(two, "wall.0")).toBe(true);
    for (const missing of ["wall.1", "wall.2", "screen.0", "shelf.0"]) expect(isInSample(two, missing), missing).toBe(false);
  });
});
