import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const NOINDEX = '<meta name="robots" content="noindex, nofollow">';

describe("guest pages stay out of search results", () => {
  it("tags the event page, join screen and slideshow", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Hidden", "2026-06-01", TOKEN, Date.now())
      .run();

    const join = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`)).text();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Cleo" } })).text();
    const slideshow = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/slideshow`)).text();

    expect(join).toContain(NOINDEX);
    expect(page).toContain(NOINDEX);
    expect(slideshow).toContain(NOINDEX);
  });

  it("tags the password gate", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Locked", "2026-06-01", "f6".repeat(16), Date.now())
      .run();
    await env.DB.prepare("UPDATE events SET password_hash = 'x' WHERE share_token = ?").bind("f6".repeat(16)).run();
    const gate = await (await exports.default.fetch(`${ORIGIN}/e/${"f6".repeat(16)}`)).text();
    expect(gate).toContain(NOINDEX);
  });
});
