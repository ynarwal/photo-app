import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS, SAMPLE_PHOTOS, SAMPLES, parseSampleKind } from "../src/features/demo";
import { samplePhotoSvg } from "../src/features/demo/sample-photos";

const NEW_KINDS = ["birthday", "race", "conference", "trip", "work", "street"] as const;

function get(path: string, init?: RequestInit) {
  return exports.default.fetch(`https://example.com${path}`, { redirect: "manual", ...init });
}

describe("the seven kinds of sample event", () => {
  it("reads a kind from the address and falls back to the wedding", () => {
    for (const kind of SAMPLE_KINDS) expect(parseSampleKind(kind)).toBe(kind);
    for (const unknown of ["", "Trip", "funeral", null, undefined]) expect(parseSampleKind(unknown)).toBe("wedding");
  });

  it("gives every kind its own complete content", () => {
    expect(SAMPLES.wedding.photos).toBe(SAMPLE_PHOTOS);
    for (const kind of NEW_KINDS) expect(SAMPLES[kind].photos, kind).toHaveLength(8);
    for (const kind of SAMPLE_KINDS) {
      const { photos, albums, challenges, likers, note } = SAMPLES[kind];
      const albumIds = albums.map((album) => album.id);
      expect(new Set(challenges).size, kind).toBe(3);
      expect(note.length, kind).toBeLessThanOrEqual(80);
      for (const photo of photos) {
        expect(photo.album === null || albumIds.includes(photo.album), photo.id).toBe(true);
        expect(photo.likes, photo.id).toBeLessThanOrEqual(likers.length);
      }
    }
    const names = SAMPLE_KINDS.map((kind) => SAMPLES[kind].name);
    expect(new Set(names).size).toBe(SAMPLE_KINDS.length);
  });

  it("never shares a photo between kinds", () => {
    const photos = SAMPLE_KINDS.flatMap((kind) => SAMPLES[kind].photos);
    expect(new Set(photos.map((photo) => photo.id)).size).toBe(photos.length);
    expect(new Set(photos.map(samplePhotoSvg)).size).toBe(photos.length);
  });

  it("shows the kind asked for at /demo, with only its own photos", async () => {
    for (const kind of NEW_KINDS) {
      const page = await (await get(`/demo?kind=${kind}`)).text();
      const sample = SAMPLES[kind];
      expect(page).toContain(`<h1>${sample.name}</h1>`);
      expect(page).toContain(sample.note);
      expect(page).toContain("nothing you do here is saved");
      expect(page).toContain('aria-label="8 photos"');
      for (const photo of sample.photos) expect(page).toContain(`/e/demo/${kind}/photos/${photo.id}/thumb`);
      expect(page).not.toContain(SAMPLE_PHOTOS[0].id);
    }
    const unknown = await (await get("/demo?kind=funeral")).text();
    expect(unknown).toContain("<h1>Maya &#38; Theo’s wedding</h1>");
  });

  it("keeps the kind through the guest filter, the slideshow, the name form and the zip", async () => {
    const byMartha = await (await get("/demo?kind=trip&by=Martha")).text();
    const martha = SAMPLES.trip.photos.filter((photo) => photo.guest === "Martha");
    expect([...byMartha.matchAll(/class="open" data-id/g)]).toHaveLength(martha.length);
    expect(await (await get("/e/demo/trip/slideshow")).text()).toContain("Lisbon trip");
    expect((await get("/e/demo/trip/name", { method: "POST" })).headers.get("location")).toBe("/demo?kind=trip");
    const zip = new TextDecoder().decode(await (await get("/e/demo/trip/photos.zip")).arrayBuffer());
    expect([...zip.matchAll(/PK\x03\x04/g)]).toHaveLength(8);
  });

  it("draws every new photo and prefers a real one from the bucket while on the trial", async () => {
    for (const kind of NEW_KINDS) {
      for (const photo of SAMPLES[kind].photos) {
        const drawn = await get(`/e/demo/${kind}/photos/${photo.id}/thumb`);
        expect(drawn.headers.get("content-type"), photo.id).toBe("image/svg+xml");
        expect(await drawn.text(), photo.id).not.toMatch(/undefined|NaN/);
      }
      const first = SAMPLES[kind].photos[0];
      await env.PHOTOS.put(`demo/${first.id}/thumb`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
      const real = await get(`/e/demo/${kind}/photos/${first.id}/thumb`, { headers: { cookie: "sample_photos=real" } });
      expect(real.headers.get("content-type")).toBe("image/jpeg");
      expect([...new Uint8Array(await real.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    }
  });

  it("answers likes with the kind's own guests and refuses another kind's photo", async () => {
    const first = SAMPLES.work.photos[0];
    const likes = (await (await get(`/e/demo/work/photos/${first.id}/like`)).json()) as { names: string[] };
    expect(likes.names).toEqual(SAMPLES.work.likers.slice(0, first.likes));
    expect((await get(`/e/demo/trip/photos/${first.id}/thumb`)).status).toBe(404);
  });
});
