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
  it("puts the photos on black with a dark join card striped in the band colour", async () => {
    const page = await slideshowPage("a1".repeat(16), "now");
    expect(page).toContain("html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8; font-family: \"Albert Sans\"");
    expect(page).toContain("#corner { position: fixed; left: 4.4vh; bottom: 4.4vh;");
    expect(page).toContain("#join { display: flex; align-items: center; gap: 2.2vh; padding: 2.2vh; background: #0f0f0f; border-radius: 3vh; box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.85);");
    expect(page).toContain("#join { border-top: 6px solid #1f4fd8; }");
    expect(page).toContain("#join .qr { flex: none; width: 15vh; height: 15vh; background: #ffffff; border-radius: 2.2vh; padding: 1vh;");
    expect(page).toMatch(/#join \.name \{[^}]*font-weight: 600; font-size: 3\.9vh;[^}]*letter-spacing: -0\.03em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
    expect(page).toContain("#frame-counter { flex: none; color: #b4b4b4; font-family: \"JetBrains Mono\"");
    expect(page).toContain("font-weight: 500; font-size: 2.1vh; line-height: 1; font-variant-numeric: tabular-nums; }");
    expect(page).toContain("#join .hint { margin: 0; font-size: 2.5vh; font-weight: 600;");
    expect(page).toContain("max-height: 4vh; width: auto; height: auto; border-radius: 0.6vh;");
    expect(page).toContain("#credit { margin: 0; padding: 0.9vh 1.8vh; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px); border-radius: 999px; color: #e8e8e8; font-weight: 600; font-size: 2vh;");
    expect(page).toContain("#stage .slide.zoom { animation: slide-zoom var(--slide-s, 6s) linear forwards; }");
    expect(page).toContain('<link rel="preload" href="/fonts/albert-sans-variable.woff2" as="font"');
    expect(page).toContain('@font-face { font-family: "JetBrains Mono";');
    expect(page).not.toContain("wrapper-800.woff2");
    expect(page).not.toContain("uppercase");
    for (const colour of OLD_COLOURS) expect(page).not.toContain(colour);
  });

  it("waits for the first photo on black under a band-colour stripe", async () => {
    const page = await slideshowPage("a2".repeat(16), "now");
    expect(page).toContain("background: #000000; border-top: 6px solid var(--wrapper-fill); color: #e8e8e8;");
    expect(page).toMatch(/#empty \.name \{[^}]*font-weight: 600; font-size: 6vh;/);
    expect(page).toContain("#empty .qr { width: min(48vh, 80vw); height: min(48vh, 80vw); background: #ffffff; border-radius: 2.4vh;");
    expect(page).toContain("#empty .first { margin: 0; font-size: 4vh; font-weight: 600;");
    expect(page).toContain("#empty .waiting { margin: 0; font-size: 2.4vh; font-weight: 400; color: #b4b4b4; }");
    expect(page).toMatch(/#card \.name \{[^}]*font-weight: 600; font-size: 6vh;/);
  });

  it("shows the reveal waiting screen on black under a band-colour stripe", async () => {
    const page = await slideshowPage("a3".repeat(16), "manual");
    expect(page).toContain("html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8;");
    expect(page).toContain("body { border-top: 6px solid var(--wrapper); box-sizing: border-box; }");
    expect(page).toMatch(/\.name \{ margin: 0; font-family: "Albert Sans"[^}]*font-weight: 600; font-size: clamp\(1\.75rem, 4\.5vw, 3\.25rem\); line-height: 1\.1; letter-spacing: -0\.03em;/);
    expect(page).toContain(".when { margin: 0; max-width: 24ch; font-size: clamp(1.75rem, 5vw, 3.5rem); font-weight: 600;");
    expect(page).toContain(".hint { margin: 0; font-size: 1.25rem; font-weight: 600; color: #b4b4b4; }");
    expect(page).toContain("#exit { position: fixed; right: 24px; bottom: 24px; color: #e8e8e8; background: rgba(58, 58, 58, 0.92);");
    expect(page).toContain("border: 1px solid rgba(255, 255, 255, 0.14);");
    expect(page).toContain('<link rel="preload" href="/fonts/albert-sans-variable.woff2" as="font"');
    expect(page).not.toContain("uppercase");
    expect(page).not.toContain("wrapper-800.woff2");
    for (const colour of OLD_COLOURS) expect(page).not.toContain(colour);
  });
});
