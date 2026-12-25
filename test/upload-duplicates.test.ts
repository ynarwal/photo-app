import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";

async function addEvent(token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function upload(token: string, original: number[], guest = "Zoe") {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", original)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=${guest}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

async function photoCount(eventId: number) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<{ n: number }>();
  return row!.n;
}

describe("duplicate uploads", () => {
  it("stores the same bytes once for the same guest", async () => {
    const token = "d".repeat(32);
    const eventId = await addEvent(token);
    const first = await upload(token, [1, 2, 3]);
    const second = await upload(token, [1, 2, 3]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(((await second.json()) as { id: string }).id).toBe(((await first.json()) as { id: string }).id);
    expect(await photoCount(eventId)).toBe(1);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects).toHaveLength(2);
  });

  it("credits the first guest when another guest sends the same file", async () => {
    const token = "e".repeat(32);
    const eventId = await addEvent(token);
    await upload(token, [4, 5], "Zoe");
    const second = await upload(token, [4, 5], "Max");
    expect(second.status).toBe(201);
    expect(await photoCount(eventId)).toBe(1);
    const row = await env.DB.prepare("SELECT guest_name FROM photos WHERE event_id = ?").bind(eventId).first<{ guest_name: string }>();
    expect(row!.guest_name).toBe("Zoe");
  });

  it("keeps a copy in each event", async () => {
    const one = await addEvent("f".repeat(32));
    const two = await addEvent("0".repeat(32));
    await upload("f".repeat(32), [7, 7]);
    await upload("0".repeat(32), [7, 7]);
    expect(await photoCount(one)).toBe(1);
    expect(await photoCount(two)).toBe(1);
  });

  it("stores the SHA-256 of the uploaded bytes", async () => {
    const token = "2".repeat(32);
    const eventId = await addEvent(token);
    const bytes = [9, 8, 7, 6];
    await upload(token, bytes);
    const digest = await crypto.subtle.digest("SHA-256", imageBytes("image/jpeg", bytes));
    const expected = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const row = await env.DB.prepare("SELECT content_hash FROM photos WHERE event_id = ?").bind(eventId).first<{ content_hash: string }>();
    expect(row!.content_hash).toBe(expected);
  });

  it("keeps different files apart", async () => {
    const token = "1".repeat(32);
    const eventId = await addEvent(token);
    await upload(token, [1]);
    await upload(token, [2]);
    expect(await photoCount(eventId)).toBe(2);
  });

  it("has R2 store the original's SHA-256", async () => {
    const token = "c".repeat(32);
    const eventId = await addEvent(token);
    const bytes = imageBytes("image/jpeg", [9, 8, 7, 6]);
    await upload(token, [9, 8, 7, 6]);
    const key = (await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects.find((o) => o.key.endsWith("/original"))!.key;
    const head = await env.PHOTOS.head(key);
    const hex = (buffer: ArrayBuffer) =>
      [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(hex(head!.checksums.sha256!)).toBe(hex(await crypto.subtle.digest("SHA-256", bytes)));
  });
});

it("says a repeat of a photo still waiting for the host is waiting too", async () => {
  const token = "e9".repeat(16);
  const eventId = await addEvent(token);
  await env.DB.prepare("UPDATE events SET approval_required = 1 WHERE id = ?").bind(eventId).run();
  const first = await (await upload(token, [5, 5, 5])).json();
  await env.DB.prepare("UPDATE events SET approval_required = 0 WHERE id = ?").bind(eventId).run();
  const repeat = await (await upload(token, [5, 5, 5], "Max")).json();
  expect(repeat).toEqual(first);
  expect(repeat).toMatchObject({ pending: true });
  expect(await photoCount(eventId)).toBe(1);
});
