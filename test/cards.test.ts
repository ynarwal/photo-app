import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const COOKIE = "session=tok-cards";
let id = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

beforeAll(async () => {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("cards@example.com", "Anna & Ben", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  id = row!.id;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("tok-cards"), "cards@example.com", Date.now() + 3600_000)
    .run();
});

async function cards(layout?: string) {
  const query = layout ? `?layout=${layout}` : "";
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/cards${query}`, { headers: { cookie: COOKIE } });
  return { status: res.status, text: await res.text() };
}

describe("print cards", () => {
  it("shows name, date, QR, instruction and link in each layout", async () => {
    for (const [layout, faces, size] of [["a6", 1, "A6"], ["tent", 2, "A4 landscape"], ["a4", 1, "A4"]] as const) {
      const { status, text } = await cards(layout);
      expect(status).toBe(200);
      expect(text.match(/class="qr"><svg/g)?.length).toBe(faces);
      expect(text).toContain("Anna &#38; Ben");
      expect(text).toContain("Mon 1 Jun");
      expect(text).toContain("Scan to add your photos, no app needed");
      expect(text).toContain(`/e/${TOKEN.slice(0, 6)}…`);
      expect(text).not.toContain(TOKEN);
      expect(text).toContain(`size: ${size};`);
    }
  });

  it("falls back to the A6 card for an unknown layout", async () => {
    expect((await cards("bogus")).text).toContain("size: A6;");
  });

  it("is linked from the host event page and needs a host session", async () => {
    const page = await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: COOKIE } });
    expect(await page.text()).toContain(`href="/host/events/${id}/cards"`);
    const anon = await exports.default.fetch(`${ORIGIN}/host/events/${id}/cards`);
    expect(anon.status).toBe(404);
  });
});
