import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "c".repeat(32);

async function addEvent(token = TOKEN) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

function post(token: string, original: File, thumb: File | null, cookie: string | null = "guest_name=Zoe") {
  const body = new FormData();
  body.append("original", original);
  if (thumb) body.append("thumb", thumb);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: cookie ? { cookie } : {},
  });
}

const jpeg = (size = 10) => new File([new Uint8Array(size)], "a.jpg", { type: "image/jpeg" });

describe("photo upload", () => {
  it("stores original and thumbnail in R2 and records the photo", async () => {
    const eventId = await addEvent();
    const response = await post(TOKEN, jpeg(), jpeg(5));
    const { id } = (await response.json()) as { id: string };

    expect(response.status).toBe(201);
    expect(await env.PHOTOS.head(`events/${eventId}/${id}/original`)).not.toBeNull();
    expect(await env.PHOTOS.head(`events/${eventId}/${id}/thumb`)).not.toBeNull();
    const row = await env.DB.prepare("SELECT event_id, guest_name, created_at FROM photos WHERE id = ?")
      .bind(id)
      .first<{ event_id: number; guest_name: string; created_at: number }>();
    expect(row).toMatchObject({ event_id: eventId, guest_name: "Zoe" });
    expect(row!.created_at).toBeGreaterThan(0);
  });

  it("rejects an unknown event token", async () => {
    const response = await post("d".repeat(32), jpeg(), jpeg());
    expect(response.status).toBe(404);
  });

  it("rejects non-images", async () => {
    await addEvent("e".repeat(32));
    const file = new File(["hi"], "a.txt", { type: "text/plain" });
    expect((await post("e".repeat(32), file, jpeg())).status).toBe(415);
    const svg = new File(["<svg/>"], "a.svg", { type: "image/svg+xml" });
    expect((await post("e".repeat(32), svg, jpeg())).status).toBe(415);
  });

  it("rejects files over 25 MB", async () => {
    await addEvent("f".repeat(32));
    const big = new File([new Uint8Array(25 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" });
    expect((await post("f".repeat(32), big, jpeg())).status).toBe(413);
  });

  it("requires a thumbnail and a guest name", async () => {
    await addEvent("1".repeat(32));
    expect((await post("1".repeat(32), jpeg(), null)).status).toBe(400);
    expect((await post("1".repeat(32), jpeg(), jpeg(), null)).status).toBe(403);
  });

  it("shows a multiple-image upload input on the event page", async () => {
    await addEvent("2".repeat(32));
    const page = await exports.default.fetch(`${ORIGIN}/e/${"2".repeat(32)}`, { headers: { cookie: "guest_name=Zoe" } });
    expect(await page.text()).toContain('accept="image/*" multiple');
  });
});
