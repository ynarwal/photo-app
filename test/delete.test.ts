import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const DELETE_MARKUP = '<button type="button" class="delete">';
const jpeg = (size: number) => new File([new Uint8Array(size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function setup(token: string, host: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(host, "Party", "2026-06-01", token, Date.now())
    .run();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: "guest_name=Ann" },
  });
  return ((await res.json()) as { id: string }).id;
}

const del = (token: string, id: string, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/delete`, {
    method: "POST",
    headers: cookie ? { cookie } : {},
  });

describe("host deletes a photo", () => {
  it("removes the row and both files", async () => {
    const token = "a".repeat(32);
    const id = await setup(token, "owner@example.com");
    const cookie = await signIn("owner@example.com", "tok-owner-1");
    const res = await del(token, id, cookie);
    expect(res.status).toBe(204);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()).toBeNull();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    expect(await env.PHOTOS.head(`events/${event!.id}/${id}/original`)).toBeNull();
    expect(await env.PHOTOS.head(`events/${event!.id}/${id}/thumb`)).toBeNull();
    expect((await del(token, id, cookie)).status).toBe(404);
  });

  it("refuses guests and other hosts", async () => {
    const token = "b".repeat(32);
    const id = await setup(token, "owner2@example.com");
    const other = await signIn("other@example.com", "tok-other-1");
    expect((await del(token, id)).status).toBe(403);
    expect((await del(token, id, "guest_name=Ann")).status).toBe(403);
    expect((await del(token, id, other)).status).toBe(403);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()).not.toBeNull();
  });

  it("shows delete buttons only to the event's host", async () => {
    const token = "c".repeat(32);
    await setup(token, "owner3@example.com");
    const owner = await signIn("owner3@example.com", "tok-owner-3");
    const other = await signIn("other3@example.com", "tok-other-3");
    const page = (cookie: string) =>
      exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Ann; ${cookie}` } }).then((r) => r.text());
    expect(await page(owner)).toContain(DELETE_MARKUP);
    expect(await page(other)).not.toContain(DELETE_MARKUP);
    expect(await page("x=1")).not.toContain(DELETE_MARKUP);
  });
});
