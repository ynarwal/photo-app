import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";

const TOKEN = "c7".repeat(16);
const SESSION = "light-table-print";
let id = 0;

beforeAll(async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, wrapper) VALUES ('print@example.com', 'Maya and Tom', '2026-06-01', ?, ?, 'plum') RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  id = event!.id;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION));
  const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'print@example.com', ?)").bind(tokenHash, Date.now() + 3600_000).run();
});

async function kit(layout: string): Promise<string> {
  const response = await exports.default.fetch(`https://example.com/host/events/${id}/cards?layout=${layout}`, { headers: { cookie: `session=${SESSION}` } });
  expect(response.status).toBe(200);
  return response.text();
}

it("sets the event's name large and thin on the tent and the sign, and in Albert Sans on the small card", async () => {
  const page = await kit("tent");
  expect(page).toContain(".sheet.tent .face h2 { -webkit-line-clamp: 2; font: 300 4.4cqw/1.04 var(--font-display); letter-spacing: 0; }");
  expect(page).toContain(".sheet.a4 .face h2 { font: 300 12cqw/1.04 var(--font-display); letter-spacing: 0; }");
  expect(page).toMatch(/\.face h2 \{[^}]*font: 600 4\.6cqw\/1\.2 var\(--font\);/);
});

it("puts the date above the name and the link's host part in the small print grey", async () => {
  const page = await kit("a6");
  expect(page).toContain(".face .when { order: -1; font-size: 3.2cqw; color: #666666; }");
  expect(page).toContain(".face .url .origin { color: #666666; }");
  expect(page).toContain(`<span class="origin">localhost:8787</span>/e/${TOKEN.slice(0, 6)}…`);
});

it("shows the default line on the sign, whatever colour the event was once given, as a stripe above ink on white, never behind text", async () => {
  const page = await kit("a4");
  expect(page).toMatch(/\.sheet\.a4 \.band \{[^}]*background: #fff; border-top: 4cqw solid #1f4fd8; color: #1b1b1b;/);
  expect(page).not.toMatch(/\.sheet\.a4 \.band \{[^}]*background: #1f4fd8/);
  expect(page).not.toContain("#6d2f7a");
});
