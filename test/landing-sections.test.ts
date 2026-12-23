import { describe, expect, it } from "vitest";
import { SHARE_ORIGIN, qrSvg } from "../src/core/html";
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
    expect(headings).toEqual([".landing main h2", ".landing main .closing h2", ".landing .price-offers h2"]);
    expect(LANDING_CSS).toContain(".landing .price-offers h2 { max-width: none; font: 300 34px/1.04 var(--font-display); }");
  });

  it("spaces sections between 72px and 120px apart", () => {
    expect(LANDING_CSS).toContain("--section-gap: clamp(72px, 8vw, 120px);");
    expect(LANDING_CSS).toContain(".landing main > * { margin-block: var(--section-gap); }");
  });

  it("lays pictures in sunken trays, and the slideshow on a black band", () => {
    expect(LANDING_DEMO_CSS).toContain(".landing .tray { margin-top: 48px; border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); color: var(--fg); }");
    for (const tray of ['class="entries tray"', '<div class="tray"><figure class="viewer"']) expect(landingPage(false)).toContain(tray);
    expect(LANDING_CSS).toContain(".landing .screen-show .stage { margin: 48px calc(-1 * var(--pad)) 0; background: var(--photo-ground);");
    expect(LANDING_CSS).not.toContain(".stage.cobalt");
  });

  it("puts the lede under the heading, at most 60 characters wide, and two pictures side by side from 900px", () => {
    expect(LANDING_CSS).toContain(".landing .lede { max-width: 60ch; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(landingPage(false)).not.toContain('class="split');
    expect(LANDING_CSS).toContain(".landing .twins { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);");
  });

  it("shows each step with a mono number and its text", () => {
    expect(LANDING_DEMO_CSS).toContain(".landing .steps li { min-width: 0; counter-increment: step; }");
    expect(LANDING_DEMO_CSS).toContain(".landing .step-text::before { content: counter(step); color: var(--muted); font: 500 18px/1.4 var(--mono); }");
    expect(LANDING_DEMO_CSS).toMatch(/\.landing \.step-text \{[^}]*font: 600 18px\/1\.4 var\(--font\);/);
    const page = landingPage(false);
    const steps = [...page.matchAll(/<p class="step-text">([^<]*)<\/p>/g)].map((match) => match[1]);
    expect(steps).toEqual([
      "You create an event and get a link and QR code.",
      "Guests point their phone’s camera at the code, type their name and add photos.",
      "Everyone can see and download every photo, unless you hold some back.",
    ]);
  });

  it("draws the host's sign with its QR code, then a guest's phone looking at it, then everyone's photos", () => {
    const page = landingPage(false, undefined, "trip");
    const how = page.slice(page.indexOf('<ol class="steps">'), page.indexOf("</ol>"));
    const [sign = "", guest = "", everyone = ""] = how.split("<li>").slice(1);
    const code = `data-code>${qrSvg(`${SHARE_ORIGIN}/demo?kind=trip`)}</div>`;
    expect(sign).toContain(code);
    expect(sign).toContain("Scan to add your photos");
    expect(guest).toContain(code);
    expect(guest).toContain('aria-label="Add photos"');
    expect(everyone).not.toContain("data-code");
    expect(everyone.match(/<img data-place="wall\.\d" [^>]*loading="lazy">/g)).toHaveLength(4);
    expect(everyone).toContain('data-say="wall-count">004</span> photos');
  });

  it("draws the small pictures like the product", () => {
    expect(LANDING_DEMO_CSS).toMatch(/\.step-add \{[^}]*background: var\(--gold\); color: var\(--on-gold\);/);
    expect(LANDING_DEMO_CSS).toMatch(/\[data-stage\] > button \{[^}]*background: var\(--accent\); color: var\(--accent-fg\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.entry \{[^}]*border-radius: var\(--radius-control\); background: var\(--raised\); box-shadow: var\(--shadow-1\);/);
    expect(LANDING_CSS).toMatch(/\.landing \.slide-corner \{[^}]*border-radius: 8px; background: #1f1f1f;/);
    expect(LANDING_CSS).toMatch(/\.landing \.tent \{[^}]*background: #ffffff; color: #1b1b1b;/);
    expect(LANDING_CSS).not.toContain(".tent::before");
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
    expect(LANDING_CSS).toContain(".landing section.fade :is(h2, .stage, .steps, .tray, .questions) { opacity: 0; transform: translateY(16px); }");
    expect(LANDING_CSS).toContain("transition: opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease);");
    expect(LANDING_CSS).toContain(".landing section.fade.shown :is(.stage, .steps, .tray, .questions) { transition-delay: 70ms; }");
    expect(LANDING_CSS).toContain("@media (prefers-reduced-motion: reduce) { .landing section.fade :is(h2, .stage, .steps, .tray, .questions) { transform: none; } }");
  });

  it("fades the rest of a section in with its heading, not at once", () => {
    expect(LANDING_CSS).toContain(".landing section.fade { opacity: 0; }");
    expect(LANDING_CSS).toContain(".landing section.fade.shown { opacity: 1; transition: opacity var(--dur-slow) var(--ease); }");
  });
});
