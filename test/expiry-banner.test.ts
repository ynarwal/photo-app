import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { expirySheet } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 86400_000;

const fetchPage = async (token: string) => (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } })).text();

async function guestPage(token: string, expiresIn: number) {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind("b@example.com", "Banner", "2026-06-01", token, Date.now(), Date.now() + expiresIn)
    .run();
  return fetchPage(token);
}

describe("expiry sheet", () => {
  it("replaces the banner with a days-left button and a sheet with a download link", async () => {
    const token = "b1".repeat(16);
    const page = await guestPage(token, 10 * DAY);
    expect(page).not.toContain("expiry-banner");
    expect(page).toContain('<button type="button" id="days-left" class="soon"');
    expect(page).toContain('id="expiry-sheet"');
    expect(page).toContain("will be deleted on");
    expect(page).toContain(`href="/e/${token}/photos.zip"`);
  });

  it("is absent more than 14 days before expiry, when guests see no days left at all", async () => {
    const page = await guestPage("b2".repeat(16), 15 * DAY);
    expect(page).not.toContain('id="expiry-sheet"');
    expect(page).not.toContain('id="days-left"');
    expect(page).toContain('<p id="dateline">Mon 1 Jun</p>');
  });

  it("goes away when the event is extended", async () => {
    const token = "b3".repeat(16);
    expect(await guestPage(token, 3 * DAY)).toContain('id="expiry-sheet"');
    await env.DB.prepare("UPDATE events SET expires_at = expires_at + ? WHERE share_token = ?").bind(90 * DAY, token).run();
    expect(await fetchPage(token)).not.toContain('id="expiry-sheet"');
  });

  it("formats the deletion date like event dates", () => {
    const event = { id: 1, host_email: "", name: "", event_date: "", share_token: "t", wrapper: "cobalt", expires_at: Date.UTC(2026, 11, 20) };
    expect(expirySheet(event, Date.UTC(2026, 11, 9))).toContain("deleted on Sun 20 Dec.");
    expect(expirySheet(event, Date.UTC(2026, 10, 30))).toBe("");
  });
});
