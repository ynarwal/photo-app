import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f0".repeat(16);
const FONT_PATH = "/fonts/wrapper-800.woff2";
const ALBERT_PATH = "/fonts/albert-sans-variable.woff2";

async function makeEvent(token: string, revealMode = "now") {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind("font@example.com", "Font party", "2026-06-01", token, Date.now(), revealMode)
    .run();
}

function firstFamily(stack: string): string {
  return stack.split(",")[0]!.trim();
}

describe("the Wrapper font", () => {
  it("is served from our own origin as a cached WOFF2 file", async () => {
    const res = await exports.default.fetch(`${ORIGIN}${FONT_PATH}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("font/woff2");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("wOF2");
    expect(bytes.length).toBeGreaterThan(10_000);
    expect(bytes.length).toBeLessThan(40_000);
  });

  it("leaves the event page to Albert Sans, which is named first, preloaded and set on the event name", async () => {
    await makeEvent(TOKEN);
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`));
    expect(page).toContain(`@font-face { font-family: "Albert Sans"; src: url("${ALBERT_PATH}") format("woff2");`);
    expect(page).toContain("font-display: swap;");
    const stack = page.match(/--font: ([^;]+);/)![1]!;
    expect(firstFamily(stack)).toBe('"Albert Sans"');
    expect(page).toContain(`<link rel="preload" href="${ALBERT_PATH}" as="font" type="font/woff2" crossorigin>`);
    expect(page).toContain("body.event #top h1 { margin: 0; font: 600 17px/1.25 var(--font);");
  });

  it("names the event in Alumni Sans on the slideshow and the reveal waiting screen", async () => {
    await makeEvent("f1".repeat(16));
    const slideshow = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${"f1".repeat(16)}/slideshow`));
    expect(firstFamily(slideshow.match(/#join \.name \{[^}]*font-family: ([^;]+);/)![1]!)).toBe('"Alumni Sans"');
    expect(slideshow).toContain('@font-face { font-family: "Alumni Sans";');

    await makeEvent("f2".repeat(16), "manual");
    const waiting = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${"f2".repeat(16)}/slideshow`));
    expect(firstFamily(waiting.match(/\.name \{[^}]*font-family: ([^;]+);/)![1]!)).toBe('"Alumni Sans"');
    expect(waiting).toContain('@font-face { font-family: "Alumni Sans";');
  });
});
