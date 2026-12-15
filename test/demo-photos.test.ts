import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SAMPLE_PHOTOS } from "../src/features/demo";

const ORIGIN = "https://example.com";
const FIRST = SAMPLE_PHOTOS[0]!;
const SECOND = SAMPLE_PHOTOS[1]!;

function get(path: string) {
  return exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual" });
}

describe("real photographs in the sample event", () => {
  it("serves a JPEG from demo/ and falls back to the drawn scene for the rest", async () => {
    await env.PHOTOS.put(`demo/${FIRST.id}/thumb`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));

    const real = await get(`/e/demo/photos/${FIRST.id}/thumb`);
    expect(real.status).toBe(200);
    expect(real.headers.get("content-type")).toBe("image/jpeg");
    expect([...new Uint8Array(await real.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0xd9]);

    const drawnSize = await get(`/e/demo/photos/${FIRST.id}/display`);
    expect(drawnSize.headers.get("content-type")).toBe("image/svg+xml");
    const drawnPhoto = await get(`/e/demo/photos/${SECOND.id}/thumb`);
    expect(drawnPhoto.headers.get("content-type")).toBe("image/svg+xml");
  });

  it("answers a repeat request carrying the ETag with 304 and no body", async () => {
    await env.PHOTOS.put(`demo/${FIRST.id}/display`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    const object = await env.PHOTOS.head(`demo/${FIRST.id}/display`);

    const first = await get(`/e/demo/photos/${FIRST.id}/display`);
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag");
    expect(etag).toBe(object!.httpEtag);
    await first.arrayBuffer();

    const repeat = await exports.default.fetch(`${ORIGIN}/e/demo/photos/${FIRST.id}/display`, { headers: { "if-none-match": etag! } });
    expect(repeat.status).toBe(304);
    expect(repeat.headers.get("etag")).toBe(etag);
    expect(await repeat.text()).toBe("");

    const stale = await exports.default.fetch(`${ORIGIN}/e/demo/photos/${FIRST.id}/display`, { headers: { "if-none-match": '"stale"' } });
    expect(stale.status).toBe(200);
    expect([...new Uint8Array(await stale.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });

  it("keeps demo files out of real events and real photos out of the demo route", async () => {
    await env.PHOTOS.put(`demo/${FIRST.id}/original`, "demo-bytes");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("host@example.com", "Real", "2026-06-01", "real-event-token", Date.now())
      .first<{ id: number }>();
    const realId = "11111111-1111-4111-8111-111111111111";
    await env.PHOTOS.put(`events/${row!.id}/${realId}/thumb`, "real-bytes");

    const viaEvent = await get(`/e/real-event-token/photos/${FIRST.id}/original`);
    expect(viaEvent.status).toBe(404);
    const viaDemo = await get(`/e/demo/photos/${realId}/thumb`);
    expect(viaDemo.status).toBe(404);
    const traversal = await get(`/e/demo/photos/${FIRST.id}/../${realId}/thumb`);
    expect(traversal.headers.get("content-type")).not.toBe("image/jpeg");
    expect(await traversal.text()).not.toContain("real-bytes");
  });
});
