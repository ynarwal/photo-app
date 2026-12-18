import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(token: string, expiresAt: number) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind("nf@example.com", "Secret Wedding", "2026-06-01", token, Date.now(), expiresAt)
    .run();
}

describe("not found page", () => {
  it("has a full-width top bar of material like the host pages", async () => {
    const body = await (await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}`)).text();
    expect(body).toMatch(/\.not-found \.band \{[^}]*margin: 0;[^}]*padding:[^}]*var\(--pad\)[^}]*background: var\(--material\)/);
    expect(body).toMatch(/body\.not-found \{[^}]*max-width: none/);
  });

  it("names the site with the wordmark, with no uppercase label and no Wrapper font", async () => {
    const body = await (await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}`)).text();
    expect(body).toContain('<header class="band"><a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a></header>');
    expect(body).not.toContain("uppercase");
    expect(body).not.toContain("--font-wrapper");
    expect(body).toContain(".not-found .label { display: flex; align-items: center; gap: 10px; margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); letter-spacing: -0.02em;");
    expect(body).toContain(".not-found .label::before { content: \"\"; flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--danger-text); }");
    expect(body).toContain("min-height: 52px; margin-top: var(--space-xl); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg);");
    expect(body).toContain(".not-found .band { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top));");
    expect(body).toContain("border-bottom: 1px solid var(--hairline); }");
    expect(body).not.toContain("--wrapper-cobalt");
  });

  it("keeps the event list band full width", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await sha256("s-nf-band"), "nf-band@example.com", Date.now() + 3600_000)
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: "session=s-nf-band" } });
    const html = await res.text();
    expect(html).not.toMatch(/body\.host \{ max-width: 75rem/);
    expect(html).toMatch(/body\.host \{ --pad: max\(var\(--space-md\), calc\(\(100% - 75rem\) \/ 2\)\)/);
  });

  it("is a designed page with the band and label, and no event details", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}`);
    const body = await res.text();
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(body).toContain('class="band"');
    expect(body).toContain("Link not working");
    expect(body).toContain("Ask the host for the current link or QR code");
    expect(body).toContain('<a class="home" href="/">');
  });

  it("is identical for unknown, revoked and expired links", async () => {
    const revoked = "r".repeat(32);
    const expired = "x".repeat(32);
    await makeEvent(revoked, Date.now() + 86_400_000);
    await env.DB.prepare("UPDATE events SET share_token = ? WHERE share_token = ?").bind("n".repeat(32), revoked).run();
    await makeEvent(expired, Date.now() - 1000);

    const unknown = await exports.default.fetch(`${ORIGIN}/e/${"u".repeat(32)}`);
    const oldLink = await exports.default.fetch(`${ORIGIN}/e/${revoked}`);
    const expiredLink = await exports.default.fetch(`${ORIGIN}/e/${expired}`);
    const bodies = [await unknown.text(), await oldLink.text(), await expiredLink.text()];

    expect([unknown.status, oldLink.status, expiredLink.status]).toEqual([404, 404, 404]);
    expect(bodies[1]).toBe(bodies[0]);
    expect(bodies[2]).toBe(bodies[0]);
    expect(bodies[0]).not.toContain("Secret Wedding");
  });

  it("serves the landing page only at /", async () => {
    expect((await exports.default.fetch(`${ORIGIN}/foo`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/`)).status).toBe(200);
  });
});
