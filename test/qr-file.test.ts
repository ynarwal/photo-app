import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const OLD_TOKEN = "d4".repeat(16);
const NEW_TOKEN = "e6".repeat(16);
let id = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function get(cookie?: string) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/qr.svg`, { headers: cookie ? { cookie } : {} });
}

beforeAll(async () => {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("qr@example.com", "Anna & Ben", "2026-06-01", OLD_TOKEN, Date.now())
    .first<{ id: number }>();
  id = row!.id;
  for (const [token, email] of [["tok-qr", "qr@example.com"], ["tok-qr-other", "other-qr@example.com"]] as const) {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash(token), email, Date.now() + 3600_000)
      .run();
  }
});

describe("QR code download", () => {
  it("gives the host an SVG file named after the event", async () => {
    const res = await get("session=tok-qr");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(res.headers.get("content-disposition")).toContain('filename="anna-ben-qr.svg"');
    const svg = await res.text();
    expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('fill="white"');
    expect(svg).toContain('fill="black"');
    expect(svg.trimEnd().endsWith("</svg>")).toBe(true);
  });

  it("changes when the link is revoked", async () => {
    const before = await (await get("session=tok-qr")).text();
    await env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(NEW_TOKEN, id).run();
    const after = await (await get("session=tok-qr")).text();
    expect(after).not.toBe(before);
  });

  it("is not available to other hosts or signed-out visitors", async () => {
    expect((await get("session=tok-qr-other")).status).toBe(404);
    expect((await get()).status).toBe(404);
  });
});
