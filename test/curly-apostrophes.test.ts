import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const EMAIL = "curly@example.com";
const SESSION = "s-curly";
const STRAIGHT_APOSTROPHE = /\p{L}'\p{L}/u;
const STRAIGHT_QUOTE = /"/;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function visibleText(html: string): string {
  return html
    .replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#39;|&apos;/g, "'");
}

async function get(path: string, cookie = ""): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

function expectCurly(html: string) {
  const text = visibleText(html).replace(/&quot;|&#34;/g, '"');
  const match = text.match(STRAIGHT_APOSTROPHE) ?? text.match(STRAIGHT_QUOTE);
  const around = match ? text.slice(Math.max(0, match.index! - 30), match.index! + 30) : "";
  expect(around).toBe("");
}

describe("curly apostrophes in page copy", () => {
  it("uses them on the landing, host home and guest page", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash(SESSION), EMAIL, Date.now() + 3600_000)
      .run();
    const token = "cc".repeat(16);
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2026-06-01', ?, ?) RETURNING id")
      .bind(EMAIL, token, Date.now())
      .first<{ id: number }>();

    expectCurly(await get("/"));
    expectCurly(await get("/host", `session=${SESSION}`));
    expectCurly(await get(`/host/events/${event!.id}`, `session=${SESSION}`));
    expectCurly(await get(`/e/${token}`, "guest_name=Zoe"));
    expectCurly(await get(`/e/${token}`));
  });
});
