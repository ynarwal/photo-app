import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("landing sections on the light table", () => {
  it("uses no Wrapper font and no flash yellow", () => {
    expect(LANDING_CSS).not.toContain("--font-wrapper");
    expect(LANDING_CSS).not.toContain("--flash-yellow");
    expect(LANDING_CSS).not.toContain("--font-counter");
  });

  it("sets section headings in Headline type", () => {
    expect(LANDING_CSS).toContain(".landing main h2 { max-width: 13em; margin: 0; color: var(--fg); font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; text-wrap: balance; }");
    const headings = [...`${LANDING_CSS}${LANDING_DEMO_CSS}`.matchAll(/^.*h2 \{[^}]*font/gm)].map(([rule]) => rule.slice(0, rule.indexOf(" {")));
    expect(headings).toEqual([".landing main h2", ".landing main .closing h2"]);
  });

  it("spaces sections between 72px and 120px apart", () => {
    expect(LANDING_CSS).toContain("--section-gap: clamp(72px, 8vw, 120px);");
    expect(LANDING_CSS).toContain(".landing main > * { margin-block: var(--section-gap); }");
  });

  it("lays pictures in sunken trays, and the slideshow on a black band", () => {
    expect(LANDING_DEMO_CSS).toContain(".landing .tray { margin-top: 48px; border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); color: var(--fg); }");
    for (const tray of ['class="steps tray"', 'class="entries tray"', '<div class="tray"><figure class="viewer"']) expect(landingPage(false)).toContain(tray);
    expect(LANDING_CSS).toContain(".landing .screen-show .stage { margin: 48px calc(-1 * var(--pad)) 0; background: var(--photo-ground);");
    expect(LANDING_CSS).not.toContain(".stage.cobalt");
  });

  it("puts the lede under the heading, at most 60 characters wide, and two pictures side by side from 900px", () => {
    expect(LANDING_CSS).toContain(".landing .lede { max-width: 60ch; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(landingPage(false)).not.toContain('class="split');
    expect(LANDING_CSS).toContain(".landing .twins { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);");
  });

  it("shows each step with a mono number and its text", () => {
    expect(LANDING_CSS).toMatch(/\.landing \.steps li \{[^}]*grid-template-columns: 7rem 1fr;/);
    expect(LANDING_CSS).toContain("color: var(--faint); font: 500 15px/1.2 var(--mono);");
    expect(LANDING_CSS).toMatch(/\.landing \.step-text \{[^}]*font: 600 17px\/1\.35 var\(--font\);/);
    const page = landingPage(false);
    expect(page).toContain('<p class="step-text" aria-hidden="true">Guests scan the QR code and type their name once.</p>');
  });

  it("draws the small pictures like the product", () => {
    expect(LANDING_CSS).toMatch(/\.mini-band \{[^}]*background: var\(--material\); border-top: 4px solid var\(--wrapper-cobalt\);/);
    expect(LANDING_CSS).toMatch(/\.mini-shutter \{[^}]*background: var\(--gold\);/);
    expect(LANDING_CSS).toMatch(/\.mini-shutter::before, \.mini-shutter::after \{[^}]*background: var\(--on-gold\);/);
    expect(LANDING_CSS).toMatch(/\.mini-btn \{[^}]*background: var\(--accent\); color: var\(--accent-fg\);/);
    expect(LANDING_CSS).toMatch(/\.mini-sheet \{[^}]*border-radius: var\(--radius-sheet\) var\(--radius-sheet\) 0 0; background: var\(--raised\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.entry \{[^}]*border-radius: var\(--radius-control\); background: var\(--raised\); box-shadow: var\(--shadow-1\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.slide-corner \{[^}]*border-top: 3px solid var\(--wrapper-cobalt\); border-radius: 8px; background: #1f1f1f;/);
    expect(LANDING_CSS).toMatch(/\.landing \.tent \{[^}]*background: #ffffff; color: #1b1b1b;/);
    expect(LANDING_CSS).toMatch(/\.landing \.tent::before \{[^}]*left: 33%; width: 34%;[^}]*background: var\(--wrapper-cobalt\);/);
  });

  it("makes the Paid mark a gold tag in mono", () => {
    expect(LANDING_DEMO_CSS).toContain(".landing :is(.paid-tag, .free-tag) { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }");
  });

  it("leaves no tile, chat list or old panel behind, and sets a guestbook note in Note type", () => {
    const page = landingPage(false);
    expect(LANDING_CSS).not.toMatch(/\.tile|\.chat|\.split|border-radius: 1[46]px/);
    expect(page).not.toMatch(/class="(tile|chat|split)/);
    expect(LANDING_CSS).toMatch(/\.landing \.entry p \{[^}]*color: var\(--fg\); font: 400 22px\/1\.32 var\(--font\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.entry footer \{[^}]*color: var\(--muted\); font: 400 13px\/1\.5 var\(--font\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.viewer \{[^}]*background: var\(--photo-ground\);/);
    expect(page.match(/<blockquote class="entry">/g)).toHaveLength(2);
  });

  it("reveals each heading and picture over the slow duration on the house curve, 70ms apart", () => {
    expect(LANDING_CSS).toContain(".landing section.fade :is(h2, .stage, .tray, .questions) { opacity: 0; transform: translateY(16px); }");
    expect(LANDING_CSS).toContain("transition: opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease);");
    expect(LANDING_CSS).toContain(".landing section.fade.shown :is(.stage, .tray, .questions) { transition-delay: 70ms; }");
    expect(LANDING_CSS).toContain("@media (prefers-reduced-motion: reduce) { .landing section.fade :is(h2, .stage, .tray, .questions) { transform: none; } }");
  });

  it("fades the rest of a section in with its heading, not at once", () => {
    expect(LANDING_CSS).toContain(".landing section.fade { opacity: 0; }");
    expect(LANDING_CSS).toContain(".landing section.fade.shown { opacity: 1; transition: opacity var(--dur-slow) var(--ease); }");
  });
});
