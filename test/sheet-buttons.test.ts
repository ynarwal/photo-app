import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const CLOSE_BUTTON = /<button type="button" class="sheet-close cancel" aria-label="Close">/;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sheetsIn(html: string): string[] {
  return html.split("<dialog").slice(1).map((part) => part.split("</dialog>")[0]!).filter((sheet) => sheet.includes('class="sheet"'));
}

it("gives every host sheet the same close control and a primary submit button", async () => {
  const cookie = "session=tok-sheet-buttons";
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("tok-sheet-buttons"), "sheets@example.com", Date.now() + 3600_000)
    .run();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("sheets@example.com", "Sheets", "2026-08-01", "sheet-buttons-token", Date.now())
    .run();
  const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind("sheet-buttons-token").first<{ id: number }>();

  const eventPage = await (await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}`, { headers: { cookie } })).text();
  const homePage = await (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } })).text();
  const sheets = [...sheetsIn(eventPage), ...sheetsIn(homePage)];

  expect(sheets.length).toBeGreaterThan(8);
  for (const sheet of sheets) {
    expect(sheet).toMatch(CLOSE_BUTTON);
    expect(sheet).not.toMatch(/class="secondary text cancel"/);
    const submits = sheet.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").match(/<button type="submit"[^>]*>/g) ?? [];
    const confirms = submits.filter((tag) => !/class="[^"]*\b(pick|danger|suggestion)\b/.test(tag));
    for (const tag of confirms) expect(tag).not.toContain("secondary");
  }
});
