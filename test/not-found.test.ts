import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

async function makeEvent(token: string, expiresAt: number) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind("nf@example.com", "Secret Wedding", "2026-06-01", token, Date.now(), expiresAt)
    .run();
}

describe("not found page", () => {
  it("is a designed page with the band and label, and no event details", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}`);
    const body = await res.text();
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(body).toContain('class="band"');
    expect(body).toContain("Link not working");
    expect(body).toContain("Ask the host for the current link or QR code");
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
});
