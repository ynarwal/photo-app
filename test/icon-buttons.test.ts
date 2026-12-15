import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const GLYPH_CONTENT = /^\s*[×‹›]\s*$|textContent = "[×‹›]"/m;

function buttonContent(html: string, id: string) {
  return html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>([\\s\\S]*?)</button>`))?.[1] ?? "";
}

describe("icon buttons", () => {
  it("draws close and arrow buttons as SVG icons, not text glyphs", async () => {
    const offenders = Object.entries(SOURCE_FILES)
      .filter(([file, source]) => !file.endsWith(".generated.ts") && GLYPH_CONTENT.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);

    const token = "c3".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("icons@example.com", "Icons", "2026-08-01", token, Date.now())
      .run();
    const guestPage = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } }).then((r) => r.text());
    for (const id of ["close", "prev", "next", "comments-close"]) {
      expect(buttonContent(guestPage, id)).toContain("<svg");
    }
  });
});
