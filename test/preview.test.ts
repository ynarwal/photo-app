import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "ab".repeat(16);
const SESSION = "preview-session";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup() {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(SESSION), "preview@example.com", Date.now() + 3600_000)
    .run();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("preview@example.com", "Preview party", "2026-06-01", TOKEN, Date.now())
    .run();
}

const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } });

describe("host preview of the guest page", () => {
  it("shows the guest page with a banner, no host controls and no guest recorded", async () => {
    await setup();
    const body = await (await get(`/e/${TOKEN}?preview=1`, `session=${SESSION}; guest_name=Host`)).text();
    expect(body).toContain("Guest preview");
    expect(body).not.toContain("Viewing as guest");
    expect(body).not.toContain('id="star-button-template"');
    const opens = await env.DB.prepare("SELECT COUNT(*) AS n FROM guest_opens").first<{ n: number }>();
    expect(opens!.n).toBe(0);
  });

  it("sets no guest cookie and ignores the preview for anyone but the host", async () => {
    const host = await get(`/e/${TOKEN}?preview=1`, `session=${SESSION}`);
    expect(host.headers.get("set-cookie")).toBeNull();
    const body = await (await get(`/e/${TOKEN}?preview=1`, "session=nope")).text();
    expect(body).not.toContain("Guest preview");
  });

  it("keeps the normal host view without the preview flag", async () => {
    const body = await (await get(`/e/${TOKEN}`, `session=${SESSION}`)).text();
    expect(body).toContain("Viewing as guest");
    expect(body).not.toContain("Guest preview");
  });

  it("offers the preview from the host event page", async () => {
    const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    const body = await (await get(`/host/events/${row!.id}`, `session=${SESSION}`)).text();
    expect(body).toContain(`href="/e/${TOKEN}?preview=1"`);
  });
});
