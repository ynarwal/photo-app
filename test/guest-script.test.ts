import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

async function sessionCookieFor(email: string, sessionToken: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(hash, email, Date.now() + 3600_000)
    .run();
  return `session=${sessionToken}`;
}

it("every inline script on the guest page parses, for a guest and for a host", async () => {
  const token = "e8".repeat(16);
  const hostEmail = "parse-host@example.com";
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(hostEmail, `Quote "it" 'now' \`<b>\` \\ end`, "2026-08-01", token, Date.now())
    .run();
  const hostCookie = await sessionCookieFor(hostEmail, "tok-parse-host");

  const cookies = { guest: "guest_name=O'Brien \"Zoe\"", host: `guest_name=Zoe; ${hostCookie}` };
  for (const [who, cookie] of Object.entries(cookies)) {
    const res = await exports.default.fetch(`https://example.com/e/${token}`, { headers: { cookie } });
    const html = await res.text();
    const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(inline.length, who).toBeGreaterThan(0);
    for (const script of inline) expect(() => new Function(script), `${who}: ${script.slice(0, 80)}`).not.toThrow();
  }
});

it("the guest page keeps only pre-paint snippets inline and loads its own script before the viewer", async () => {
  const token = "e7".repeat(16);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("t@example.com", "Inline", "2026-08-01", token, Date.now())
    .run();
  const res = await exports.default.fetch(`https://example.com/e/${token}?sort=oldest`, { headers: { cookie: "guest_name=Zoe" } });
  const html = await res.text();

  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
  for (const script of inline) expect(script.length).toBeLessThan(1000);
  expect(html).not.toContain("function selectAlbum");
  expect(html).not.toContain("function setView");

  const guestAt = html.indexOf('src="/assets/guest.');
  expect(guestAt).toBeGreaterThan(-1);
  expect(guestAt).toBeLessThan(html.indexOf('src="/assets/viewer.'));

  const config = /id="page-config" hidden data-config="([^"]*)"/.exec(html)![1]!.replaceAll("&#34;", '"').replaceAll("&quot;", '"');
  expect(JSON.parse(config)).toMatchObject({ token, guest: "Zoe", sort: "oldest", isHost: false, mine: false, by: "" });
});
