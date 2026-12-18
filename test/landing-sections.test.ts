import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("landing feature sections in Studio", () => {
  it("uses no Wrapper font and no flash yellow", () => {
    expect(LANDING_CSS).not.toContain("--font-wrapper");
    expect(LANDING_CSS).not.toContain("--flash-yellow");
    expect(LANDING_CSS).not.toContain("--font-counter");
  });

  it("sets section headings in Headline type", () => {
    expect(LANDING_CSS).toContain(".landing main h2 { margin: 0 0 var(--space-md); color: var(--fg); font: 600 32px/1.02 var(--font); letter-spacing: -0.045em; text-transform: none; white-space: pre-line; text-wrap: balance; }");
    expect(LANDING_CSS).toContain("@media (min-width: 900px) { .landing main h2 { font-size: clamp(32px, 3.61vw, 52px); } }");
  });

  it("spaces sections 112px apart on phones and 160px from 900px", () => {
    expect(LANDING_CSS).toContain(".landing main > section { margin-top: 112px; }");
    expect(LANDING_CSS).toContain("@media (min-width: 900px) { .landing main > section { margin-top: 160px; } }");
  });

  it("puts pictures on quiet rounded panels, and the slideshow on a black band", () => {
    expect(LANDING_CSS).toContain(".landing .stage { grid-area: stage; display: grid; place-items: center; margin-top: 56px; padding: 48px var(--space-lg); overflow: clip; border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline); color: var(--fg); }");
    expect(LANDING_CSS).toContain(".landing .stage.raised { box-shadow: inset 0 0 0 1px var(--hairline), var(--shadow-2); }");
    expect(LANDING_CSS).toContain(".landing .screen-show .stage { margin-inline: calc(-1 * var(--pad)); border-radius: 0; background: var(--photo-ground);");
    expect(LANDING_CSS).not.toContain(".stage.cobalt");
  });

  it("lays out the heading across seven columns and the lede across the last four from 900px", () => {
    expect(LANDING_CSS).toContain(".landing .split > p { grid-area: text; max-width: 34rem; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(LANDING_CSS).toContain(".landing .split > h2 { grid-column: 1 / span 7; grid-row: 1; align-self: end; }");
    expect(LANDING_CSS).toContain(".landing .split > p { grid-column: 9 / -1; grid-row: 1; align-self: end; max-width: none; margin: 0; }");
  });

  it("shows each step in a panel with a mono number and its text", () => {
    expect(LANDING_CSS).toMatch(/\.landing \.steps li \{[^}]*border-radius: 16px; background: var\(--raised\);/);
    expect(LANDING_CSS).toContain("color: var(--faint); font: 500 13px/1.2 var(--mono);");
    expect(LANDING_CSS).toMatch(/\.landing \.step-text \{[^}]*font: 600 17px\/1\.25 var\(--font\);/);
    const page = landingPage(false);
    expect(page).toContain('<p class="step-text" aria-hidden="true">Guests scan the QR code and type their name once.</p>');
  });

  it("draws the small pictures like the Studio product", () => {
    expect(LANDING_CSS).toMatch(/\.mini-band \{[^}]*background: var\(--material\); border-top: 4px solid var\(--wrapper-cobalt\);/);
    expect(LANDING_CSS).toMatch(/\.mini-shutter \{[^}]*background: var\(--gold\);/);
    expect(LANDING_CSS).toMatch(/\.mini-shutter::before, \.mini-shutter::after \{[^}]*background: var\(--on-gold\);/);
    expect(LANDING_CSS).toMatch(/\.mini-btn \{[^}]*background: var\(--accent\); color: var\(--accent-fg\);/);
    expect(LANDING_CSS).toMatch(/\.mini-sheet \{[^}]*border-radius: 28px 28px 0 0; background: var\(--raised\);/);
    expect(LANDING_CSS).toContain(".mini-grid .landed { outline: 3px solid var(--gold); outline-offset: -3px; }");
    expect(LANDING_CSS).toMatch(/\.landing \.slide-corner \{[^}]*border-top: 3px solid var\(--wrapper-cobalt\); border-radius: 8px; background: #1f1f1f;/);
    expect(LANDING_CSS).toMatch(/\.landing \.tent \{[^}]*background: #ffffff; color: #1b1b1b;/);
    expect(LANDING_CSS).toMatch(/\.landing \.tent::before \{[^}]*left: 33%; width: 34%;[^}]*background: var\(--wrapper-cobalt\);/);
  });

  it("makes the Paid mark a Studio badge", () => {
    expect(LANDING_CSS).toContain(".landing .paid-mark { display: flex; align-items: center; width: fit-content; height: 22px; margin-bottom: var(--space-sm); padding: 0 8px; border-radius: 6px; background: var(--surface-2); color: var(--muted); font: 550 12px/1 var(--font);");
  });

  it("makes tiles rounded panels that lift on hover, and divides the chat rows with hairlines", () => {
    expect(LANDING_CSS).toMatch(/\.landing \.tile \{[^}]*border-radius: 16px; background: var\(--raised\); box-shadow: inset 0 0 0 1px var\(--hairline\);/);
    expect(LANDING_CSS).toContain(".landing .tile h3 { margin: 0; color: var(--fg); font: 600 17px/1.2 var(--font);");
    expect(LANDING_CSS).toContain(".landing .tile p { margin: 0; color: var(--muted); font: 400 15px/1.5 var(--font);");
    expect(LANDING_CSS).toContain("@media (hover: hover) { .landing .tile.link:hover { background: var(--surface-2); } }");
    expect(LANDING_CSS).toMatch(/\.landing \.tile-arrow \{[^}]*color: var\(--faint\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.chat-points li \{[^}]*border-top: 1px solid var\(--hairline\); color: var\(--fg\); font: 400 15px\/1\.5 var\(--font\);/);
  });

  it("reveals each heading and picture over the slow duration on the house curve, 70ms apart", () => {
    expect(LANDING_CSS).toContain(".landing section.fade :is(h2, .stage, .tile-grid) { opacity: 0; transform: translateY(16px); }");
    expect(LANDING_CSS).toContain("transition: opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease);");
    expect(LANDING_CSS).toContain(".landing section.fade.shown :is(.stage, .tile-grid) { transition-delay: 70ms; }");
    expect(LANDING_CSS).toContain("@media (prefers-reduced-motion: reduce) { .landing section.fade :is(h2, .stage, .tile-grid) { transform: none; } }");
  });
});
