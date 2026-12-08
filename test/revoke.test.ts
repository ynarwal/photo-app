import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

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

async function makeEvent(host: string, token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

const revoke = (id: number, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/revoke`, {
    method: "POST",
    headers: cookie ? { cookie } : {},
    redirect: "manual",
  });

describe("host revokes a link", () => {
  it("replaces the token, 404s the old link and keeps photos", async () => {
    const old = "c".repeat(32);
    const id = await makeEvent("rev@example.com", old);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("11111111-1111-1111-1111-111111111111", id, "Ann", "image/jpeg", Date.now())
      .run();
    const cookie = await signIn("rev@example.com", "tok-rev-1");
    const res = await revoke(id, cookie);
    expect(res.status).toBe(303);
    const row = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<{ share_token: string }>();
    expect(row!.share_token).not.toBe(old);
    expect((await exports.default.fetch(`${ORIGIN}/e/${old}`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e/${row!.share_token}`)).status).toBe(200);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(id).first()).not.toBeNull();
    expect(res.headers.get("location")).toBe(`/host/events/${id}`);
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(page).toContain(row!.share_token);
    expect(page).not.toContain(old);
  });

  it("refuses visitors and other hosts", async () => {
    const token = "d".repeat(32);
    const id = await makeEvent("rev2@example.com", token);
    expect((await revoke(id)).status).toBe(302);
    const other = await signIn("other@example.com", "tok-rev-2");
    expect((await revoke(id, other)).status).toBe(404);
    const row = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<{ share_token: string }>();
    expect(row!.share_token).toBe(token);
  });
});
