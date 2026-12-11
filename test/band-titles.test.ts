import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const LONG_NAME = "Internationalization Characteristically Incomprehensibilities Unquestionably";
const EMAIL = "band-host@example.com";

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function rulesFor(html: string, selector: string): string[] {
  const css = Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), (m) => m[1]).join("\n");
  const rules = Array.from(css.matchAll(/(?:^|})\s*([^{}@]+)\{([^}]*)\}/g));
  return rules.filter((m) => m[1]!.split(",").some((s) => s.trim() === selector)).map((m) => m[2]!);
}

function expectWholeWords(html: string, selector: string) {
  const rules = rulesFor(html, selector);
  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) {
    expect(rule).not.toMatch(/overflow-wrap:\s*(anywhere|break-word)/);
    expect(rule).not.toMatch(/word-break:\s*(break-all|break-word)/);
  }
}

it("keeps the host list band title whole and moves the email out of the band", async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256("s-band"), EMAIL, Date.now() + 3600_000)
    .run();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(EMAIL, LONG_NAME, "2026-06-01", "band-host-token", Date.now())
    .run();

  const html = await (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: "session=s-band" } })).text();

  const band = html.match(/<header class="appbar">([\s\S]*?)<\/header>/)![1]!;
  expect(band).toContain("<h1>Your events</h1>");
  expect(band).not.toContain(EMAIL);
  expect(band.replace(/<button[\s\S]*?<\/button>/g, "").replace(/<[^>]*>/g, "").trim()).toBe("Your events");
  expect(html).toContain(`<p class="who" title="Signed in as ${EMAIL}">${EMAIL}</p>`);
  expect(html).toContain(LONG_NAME);
  expectWholeWords(html, ".appbar h1");
});

it("keeps the guest band title whole for a long event name", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(EMAIL, LONG_NAME, "2026-06-01", "b".repeat(32), Date.now())
    .run();

  const html = await (await exports.default.fetch(`${ORIGIN}/e/${"b".repeat(32)}`, { headers: { cookie: "guest_name=Bob" } })).text();

  expect(html).toContain(LONG_NAME);
  expectWholeWords(html, "body.event #top h1");
});
