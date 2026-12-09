import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

async function addEvent(token: string, name: string) {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", name, "2026-06-01", token, Date.now())
    .run();
}

async function upload(token: string) {
  const body = new FormData();
  body.append("original", new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([new Uint8Array([1])], "t.jpg", { type: "image/jpeg" }));
  await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: "guest_name=Cleo" } });
}

async function photoIds(token: string): Promise<string[]> {
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`);
  return ((await response.json()) as { ids: string[] }).ids;
}

describe("slideshow", () => {
  it("serves the page without asking for a name", async () => {
    const token = "c3".repeat(16);
    await addEvent(token, "Show");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Waiting for photos");
  });

  it("lists only this event's photos", async () => {
    const a = "d4".repeat(16);
    const b = "e5".repeat(16);
    await addEvent(a, "A");
    await addEvent(b, "B");
    await upload(a);
    await upload(a);
    await upload(b);
    const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = (SELECT id FROM events WHERE share_token = ?)")
      .bind(a)
      .all<{ id: string }>();
    const ids = await photoIds(a);
    expect(ids).toHaveLength(2);
    expect([...ids].sort()).toEqual(rows.results.map((r) => r.id).sort());
    expect(await photoIds(b)).toHaveLength(1);
  });

  it("is 404 for an unknown link", async () => {
    const token = "f6".repeat(16);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`)).status).toBe(404);
  });
});
