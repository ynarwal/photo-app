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

async function eventFor(email: string) {
  await env.DB.prepare("INSERT INTO events (name, event_date, host_email, share_token, created_at) VALUES ('Nav', '2026-08-01', ?, ?, ?)")
    .bind(email, (await hash(email)).slice(0, 32), Date.now())
    .run();
  return env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?")
    .bind(email)
    .first<{ id: number; share_token: string }>();
}

const get = (path: string, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }).then((r) => r.text());

describe("navigation", () => {
  it("shows the admin bar only to the owning host", async () => {
    const owner = await signIn("nav-owner@example.com", "tok-nav-1");
    const other = await signIn("nav-other@example.com", "tok-nav-2");
    const ev = await eventFor("nav-owner@example.com");
    const hostPage = await get(`/e/${ev!.share_token}`, owner);
    expect(hostPage).toMatch(new RegExp(`<button type="button" id="edit-open"[^>]*data-event-id="${ev!.id}"[^>]*data-token="${ev!.share_token}"[^>]*>.*?</svg>Edit event</button>`));
    expect(hostPage).toMatch(/<a href="\/host"><svg[^>]*>.*?<\/svg>Your events<\/a>/);
    expect(hostPage).not.toContain(">Manage<");
    const guest = await get(`/e/${ev!.share_token}`);
    expect(guest).not.toContain("Your events");
    expect(guest).not.toContain("Edit event");
    expect(guest).not.toContain(`/host/events/${ev!.id}`);
    expect(await get(`/e/${ev!.share_token}`, other)).not.toContain("Your events");
  });

  it("links back to Your events and puts sign out in the list header", async () => {
    const cookie = await signIn("nav-back@example.com", "tok-nav-3");
    const ev = await eventFor("nav-back@example.com");
    expect(await get(`/host/events/${ev!.id}`, cookie)).toMatch(/<header class="appbar"><a class="back" href="\/host"><svg[^>]*>.*?<\/svg><span>Your events<\/span><\/a>[\s\S]*<h1>Nav<\/h1>/);
    expect(await get("/host", cookie)).toMatch(/<header class="appbar"><h1>Your events<\/h1>[\s\S]*Sign out/);
  });
});
