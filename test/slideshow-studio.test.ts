import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const OLD_COLOURS = ["#111214", "#1c1d21", "#2a2c31", "#8b8f98", "#f4f5f7", "#ffd23f"];

async function slideshowPage(token: string, revealMode: string): Promise<string> {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind("studio@example.com", "Studio party", "2026-06-01", token, Date.now(), revealMode)
    .run();
  return (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
}

describe("the slideshow in Studio", () => {
  it("gives the event's name two lines on a phone held upright", async () => {
    const page = await slideshowPage("a0".repeat(16), "now");
    const phoneRules = page.slice(page.indexOf("@media (orientation: portrait) and (max-width: 599px) {"));
    expect(phoneRules).toContain("#join .name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 28px; white-space: normal;");
  });

  it("puts the photos on black with a dark join card and no coloured line", async () => {
    const page = await slideshowPage("a1".repeat(16), "now");
    expect(page).toContain("html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8; font-family: \"Albert Sans\"");
    expect(page).toContain("#corner { position: fixed; left: 4.4vh; bottom: 4.4vh;");
    expect(page).toContain("#join { display: flex; align-items: center; gap: 2.2vh; padding: 2.2vh; background: #1f1f1f; border-radius: 1.5vh; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2), 0 6px 12px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24);");
    expect(page).not.toMatch(/border-top: 6px|#1f4fd8/);
    expect(page).toContain("#join .qr { flex: none; width: 15vh; height: 15vh; background: #ffffff; border-radius: 0.74vh; padding: 1vh;");
    expect(page).toMatch(/#join \.name \{[^}]*font-weight: 300; font-size: max\(28px, 5\.9vh\);[^}]*line-height: 1\.04; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
    expect(page).toContain("#frame-counter { flex: none; color: #b4b4b4; font-family: \"JetBrains Mono\"");
    expect(page).toContain("font-weight: 500; font-size: 2.1vh; line-height: 1; font-variant-numeric: tabular-nums; }");
    expect(page).toContain("#join .hint { margin: 0; font-size: 2.5vh; font-weight: 600;");
    expect(page).toContain("max-height: 4vh; width: auto; height: auto; border-radius: 0.6vh;");
    expect(page).toContain("#credit { margin: 0; padding: 0.9vh 1.8vh; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-radius: 999px; color: #e8e8e8; font-weight: 600; font-size: 2.04vh;");
    expect(page).toMatch(/#join \.name \{[^}]*font-family: "Alumni Sans"/);
    expect(page).toContain("border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 3px; padding: 0 18px;");
    expect(page).toContain("#stage .slide.zoom { animation: slide-zoom var(--slide-s, 6s) linear forwards; }");
    expect(page).toContain('@font-face { font-family: "Alumni Sans";');
    expect(page).toContain('<link rel="preload" href="/fonts/albert-sans-variable.woff2" as="font"');
    expect(page).toContain('@font-face { font-family: "JetBrains Mono";');
    expect(page).not.toContain("wrapper-800.woff2");
    expect(page).not.toContain("uppercase");
    for (const colour of OLD_COLOURS) expect(page).not.toContain(colour);
  });

  it("waits for the first photo on black with no coloured line", async () => {
    const page = await slideshowPage("a2".repeat(16), "now");
    expect(page).toContain("background: #000000; color: #e8e8e8; text-align: center;");
    expect(page).toMatch(/#empty \.name \{[^}]*font-weight: 300; font-size: max\(34px, min\(9vh, 13vw\)\);/);
    expect(page).toContain("#empty .qr { width: min(48vh, 80vw); height: min(48vh, 80vw); background: #ffffff; border-radius: 0.74vh;");
    expect(page).toContain("#empty .first { margin: 0; font-size: 4vh; font-weight: 600;");
    expect(page).toContain("#empty .waiting { margin: 0; font-size: 2.4vh; font-weight: 400; color: #b4b4b4; }");
    expect(page).toMatch(/#card \.name \{[^}]*font-weight: 300; font-size: max\(34px, min\(9vh, 13vw\)\);/);
  });

  it("shows the reveal waiting screen on black with no coloured line", async () => {
    const page = await slideshowPage("a3".repeat(16), "manual");
    expect(page).toContain("html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8;");
    expect(page).toContain("body { box-sizing: border-box; }");
    expect(page).not.toMatch(/border-top: 6px|--wrapper/);
    expect(page).toMatch(/\.name \{ margin: 0; font-family: "Alumni Sans"[^}]*font-weight: 300; font-size: max\(34px, min\(9vh, 13vw\)\); line-height: 1\.04; text-wrap: balance;/);
    expect(page).toContain(".when { margin: 0; max-width: 40ch; font-size: max(22px, min(4vh, 5.6vw)); font-weight: 600;");
    expect(page).toContain(".hint { margin: 0; font-size: max(17px, 2.5vh); font-weight: 600; color: #b4b4b4; }");
    expect(page).toContain("#exit { position: fixed; right: 24px; bottom: 24px; color: #e8e8e8; background: rgba(58, 58, 58, 0.92);");
    expect(page).toContain("border: 1px solid rgba(255, 255, 255, 0.12);");
    expect(page).toContain('@font-face { font-family: "Alumni Sans";');
    expect(page).toContain('<link rel="preload" href="/fonts/albert-sans-variable.woff2" as="font"');
    expect(page).not.toContain("uppercase");
    expect(page).not.toContain("wrapper-800.woff2");
    for (const colour of OLD_COLOURS) expect(page).not.toContain(colour);
  });
});
