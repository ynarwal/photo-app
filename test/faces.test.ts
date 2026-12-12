import { textWithCss } from "./stylesheet";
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

const setFaces = (id: number, on: boolean, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/faces`, {
    method: "POST",
    headers: { ...(cookie ? { cookie } : {}), "content-type": "application/x-www-form-urlencoded" },
    body: on ? "faces=1" : "",
    redirect: "manual",
  });

const stored = async (id: number) =>
  (await env.DB.prepare("SELECT faces_enabled FROM events WHERE id = ?").bind(id).first<{ faces_enabled: number }>())!.faces_enabled;

const hostPage = async (id: number, cookie: string) =>
  textWithCss(await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } }));

describe("host face recognition switch", () => {
  it("starts off, turns on and off, and persists", async () => {
    const id = await makeEvent("faces1@example.com", "f".repeat(32));
    const cookie = await signIn("faces1@example.com", "tok-faces-1");
    expect(await stored(id)).toBe(0);
    const page = await hostPage(id, cookie);
    expect(page).toContain("Nobody is matched unless they turn it on");
    expect(page).not.toMatch(/name="faces"[^>]*checked/);
    expect(page).toContain('type="checkbox" role="switch" name="faces"');
    expect(page).toContain('<noscript><button type="submit" class="secondary">Save</button></noscript>');
    expect(page).toContain('input:not([type="checkbox"]) {');

    const res = await setFaces(id, true, cookie);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}`);
    expect(await stored(id)).toBe(1);
    expect(await hostPage(id, cookie)).toMatch(/name="faces"[^>]*checked/);

    await setFaces(id, false, cookie);
    expect(await stored(id)).toBe(0);
  });

  it("refuses visitors, other hosts and guests, and leaves access unchanged", async () => {
    const token = "e".repeat(32);
    const id = await makeEvent("faces2@example.com", token);
    expect((await setFaces(id, true)).status).toBe(302);
    const other = await signIn("faces-other@example.com", "tok-faces-2");
    expect((await setFaces(id, true, other)).status).toBe(404);
    await exports.default.fetch(`${ORIGIN}/e/${token}/faces`, { method: "POST", body: "faces=1" });
    expect(await stored(id)).toBe(0);

    const host = await signIn("faces2@example.com", "tok-faces-3");
    await setFaces(id, true, host);
    const row = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<{ share_token: string }>();
    expect(row!.share_token).toBe(token);
    const guestPage = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`));
    expect(guestPage).not.toMatch(/faces|Photos I'm in/i);
  });
});
