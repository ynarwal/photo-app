import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import wranglerConfig from "../wrangler.jsonc?raw";
import { sendEmail } from "../src/core/email";

const DEFINES = JSON.parse(wranglerConfig).define;
const CONFIGURED_ORIGIN = JSON.parse(DEFINES.SITE_ORIGIN);
const CONFIGURED_FROM = JSON.parse(DEFINES.EMAIL_FROM);
const REQUEST_ORIGIN = "https://example.com";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the site's domain and sender come from the build's defines", () => {
  it("puts the host's share link on the configured origin, not the request's", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-site-config"), "site-config@example.com", Date.now() + 3600_000)
      .run();
    const cookie = "session=tok-site-config";
    await exports.default.fetch(`${REQUEST_ORIGIN}/host`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name: "Configured party", date: "2026-08-01" }),
    });
    const row = await env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?")
      .bind("site-config@example.com")
      .first<{ id: number; share_token: string }>();

    const body = await (await exports.default.fetch(`${REQUEST_ORIGIN}/host/events/${row!.id}`, { headers: { cookie } })).text();

    expect(body).toContain(`data-link="${CONFIGURED_ORIGIN}/e/${row!.share_token}"`);
  });

  it("sends email from the configured address and names it as the privacy contact", async () => {
    const privacy = await (await exports.default.fetch(`${REQUEST_ORIGIN}/privacy`)).text();
    expect(privacy).toContain(`href="mailto:${CONFIGURED_FROM}"`);

    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    expect(await sendEmail(env, "invite", { to: "guest@example.com", subject: "Hello", text: "Hi" })).toBe(true);
    const [, init] = spy.mock.calls[0]!;
    expect(JSON.parse(String((init as RequestInit).body)).from).toBe(CONFIGURED_FROM);
  });
});
