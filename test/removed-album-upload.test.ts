import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
let uploadCount = 0;

async function signIn(email: string) {
  const token = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function makeEvent(email: string, token: string, date = "2026-06-01", createdAt = Date.now()) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', ?, ?, ?, ?, 'guests_50') RETURNING id",
  )
    .bind(email, date, token, createdAt, createdAt + 365 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function upload(token: string, cookie: string, album = "") {
  const body = new FormData();
  body.append("original", jpeg(50 + ++uploadCount));
  body.append("thumb", jpeg(3));
  body.append("album", album);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `${cookie}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

function post(path: string, cookie: string, fields: Record<string, string> = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body, headers: { cookie }, redirect: "manual" });
}

const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });

describe("a guest page that is open when the host removes a challenge or album", () => {
  it("still takes a photo added from a challenge the host has since removed", async () => {
    const token = "b1".repeat(16);
    const id = await makeEvent("ra@example.com", token);
    const host = await signIn("ra@example.com");
    await post(`/host/events/${id}/challenges`, host, { name: "The cake" });
    const cake = await env.DB.prepare("SELECT id FROM albums WHERE event_id = ?").bind(id).first<{ id: number }>();
    expect(await (await get(`/e/${token}`, "guest_name=Ann")).text()).toContain(`data-album="${cake!.id}"`);
    expect((await post(`/host/events/${id}/challenges/${cake!.id}/remove`, host)).status).toBe(303);

    const res = await upload(token, "guest_name=Ann", String(cake!.id));
    expect({ status: res.status, body: res.status === 201 ? "" : await res.text() }).toEqual({ status: 201, body: "" });
  });

  it("still takes a photo added to an album the host has since deleted", async () => {
    const token = "b2".repeat(16);
    await makeEvent("rb@example.com", token);
    const host = await signIn("rb@example.com");
    const made = await exports.default.fetch(`${ORIGIN}/e/${token}/albums`, { method: "POST", headers: { cookie: host, "content-type": "application/json" }, body: '{"name":"Dinner"}' });
    const { id: album } = (await made.json()) as { id: number };
    expect((await post(`/e/${token}/albums/${album}/delete`, host)).status).toBe(204);
    expect((await upload(token, "guest_name=Ann", String(album))).status).toBe(201);
  });

  it("still refuses another event's album", async () => {
    const other = await makeEvent("rc@example.com", "b5".repeat(16));
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Theirs', 0) RETURNING id").bind(other).first<{ id: number }>();
    const token = "b6".repeat(16);
    await makeEvent("rd@example.com", token);
    expect((await upload(token, "guest_name=Ann", String(album!.id))).status).toBe(400);
  });
});
