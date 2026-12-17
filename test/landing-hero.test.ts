import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("landing hero in Studio", () => {
  it("names the site with the wordmark instead of a bold app name", () => {
    const page = landingPage(false);
    const brand = page.slice(page.indexOf('<div class="brand">'), page.indexOf('<div class="hero-text">'));
    expect(brand).toContain('<span class="wordmark">localhost</span>');
    expect(brand).not.toContain("<strong>");
    expect(brand).toContain(">Sign in</a>");
  });

  it("puts the hero on the ground with no band fill or border, and the page's side margins", () => {
    expect(LANDING_CSS).toContain(".landing .band { padding: env(safe-area-inset-top) var(--pad) 48px; background: var(--bg); color: var(--fg); border-bottom: 0; }");
    expect(LANDING_CSS).toContain(".landing .hero { --pad: 80px; }");
    expect(LANDING_CSS).toContain("@media (max-width: 1199px) { .landing .hero { --pad: 48px; } }");
    expect(LANDING_CSS).toContain("@media (max-width: 719px) { .landing .hero { --pad: 20px; } }");
  });

  it("makes the header row 60px with Sign in as a quiet button", () => {
    expect(LANDING_CSS).toContain(".landing .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }");
    expect(LANDING_CSS).toMatch(/\.landing \.brand a \{[^}]*color: var\(--muted\); font: 550 15px\/1 var\(--font\);/);
    expect(LANDING_CSS).toContain("@media (hover: hover) { .landing .brand a:hover { background: var(--surface-2); color: var(--fg); } }");
    expect(LANDING_CSS).toContain(".landing .brand a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
  });

  it("sets the headline in Display type and the lede in Lead type", () => {
    expect(LANDING_CSS).toContain(".landing .band h1 { margin: var(--space-lg) 0 var(--space-md); color: var(--fg); font: 600 clamp(40px, 11vw, 46px)/0.95 var(--font); letter-spacing: -0.056em; text-transform: none; white-space: pre-line; text-wrap: balance;");
    expect(LANDING_CSS).toContain("@media (min-width: 900px) { .landing .band h1 { font-size: clamp(42px, 5.83vw, 84px); line-height: 0.92; } }");
    expect(LANDING_CSS).toContain(".landing .lead { margin: 0 0 var(--space-lg); max-width: 34rem; color: var(--muted); font: 400 17px/1.45 var(--font);");
    expect(LANDING_CSS).toContain("@media (min-width: 900px) { .landing .lead { font-size: 18px; } }");
  });

  it("makes the hero buttons large, primary and secondary, stacked on phones", () => {
    expect(LANDING_CSS).toContain(".landing .band .ctas a.cta { min-height: 52px; padding: 0 24px; border: 1px solid var(--accent); border-radius: 14px; background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font);");
    expect(LANDING_CSS).toContain(".landing .band .ctas a.cta.ghost { border-color: var(--hairline); background: var(--surface-2); color: var(--fg); }");
    expect(LANDING_CSS).toContain(".landing .band .ctas { flex-direction: column; }");
    expect(LANDING_CSS).toContain("@media (min-width: 600px) { .landing .band .ctas { flex-direction: row; } }");
    expect(LANDING_CSS).toContain(".landing .band .ctas a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
  });

  it("draws the phone as a device frame with a dark bezel and Shadow 3", () => {
    expect(LANDING_CSS).toContain(".phone { display: block; width: calc(15rem + 4px); border: 10px solid #161617; border-radius: 44px; background: #161617; color: inherit; text-decoration: none; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-3);");
    expect(LANDING_CSS).toContain(".screen { position: relative; border-radius: 34px;");
    expect(LANDING_CSS).toContain(".phone:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }");
  });

  it("gives the sample tabs the Studio tab look and the QR a white rounded tile", () => {
    expect(LANDING_CSS).toContain(".hero-tabs button { min-height: 44px; padding: 0 14px; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--muted); font: 550 14px/1.2 var(--font);");
    expect(LANDING_CSS).toContain('.hero-tabs button[aria-pressed="true"] { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline), var(--shadow-1); color: var(--safelight-ink); }');
    expect(LANDING_CSS).toContain(".scan-qr { flex: none; width: 6rem; line-height: 0; background: #fff; padding: 6px; border-radius: 12px; }");
    expect(LANDING_CSS).toMatch(/\.scan \{ display: flex;[^}]*color: var\(--muted\); font: 550 14px\/1\.4 var\(--font\);/);
  });

  it("tints selected text with the safelight", () => {
    expect(LANDING_CSS).toContain(".landing ::selection { background: color-mix(in srgb, var(--safelight) 30%, transparent); }");
  });
});
