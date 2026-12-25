import { describe, expect, it } from "vitest";
import { homeLink } from "../src/core/html";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

function rule(selector: string): string {
  const start = LANDING_CSS.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  return LANDING_CSS.slice(start, LANDING_CSS.indexOf("}", start) + 1);
}

describe("landing pricing, questions, closing and footer", () => {
  it("puts the footer's wordmark first, before its links", () => {
    expect(landingPage(false)).toContain(`<footer>${homeLink()}<a href="/weddings">Weddings</a><a href="/birthdays">Birthdays</a><a href="/races">Races</a><a href="/conferences">Conferences</a><a href="/trips">Trips</a><a href="/work-events">Work events</a><a href="/street-parties">Street parties</a><a href="/pricing">Pricing</a><a href="/gift">Give an event</a><a href="/organisers">For organisers</a><a href="/demo">Sample event</a><a href="/feedback">Feedback</a><a href="mailto:hello@example.test">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>`);
    expect(landingPage(false)).not.toContain("<footer><b>");
  });

  it("closes on the ground with no cobalt band", () => {
    const closingRules = LANDING_CSS.split("\n").filter((line) => line.includes(".closing"));
    expect(closingRules.length).toBeGreaterThan(0);
    for (const line of closingRules) expect(line).not.toContain("--wrapper-cobalt");
    for (const line of closingRules) expect(line).not.toContain("text-align");
    expect(rule(".landing .closing")).toContain("background: var(--bg); color: var(--fg);");
    expect(rule(".landing main .closing h2")).toContain("margin: 0 0 32px; color: var(--fg); font: 200 clamp(44px, 5vw, 72px)/1 var(--font-display);");
  });

  it("makes the closing and sticky bar buttons large primary and secondary buttons", () => {
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta")).toContain("min-height: 52px; padding: 0 22px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font);");
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta.ghost")).toContain("border-color: var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg);");
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta:focus-visible")).toContain("outline: 2px solid var(--fg);");
  });

  it("sets the prices in one raised panel with mono figures", () => {
    expect(rule(".landing .price-list")).toContain("border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1);");
    expect(rule(".landing .price-list li")).toContain("min-height: 56px; padding: 16px 20px; color: var(--fg); font: 400 15px/1.2 var(--font);");
    expect(rule(".landing .price-list li + li")).toContain("border-top: 1px solid var(--hairline);");
    expect(rule(".landing .price-list .price")).toContain("color: var(--fg); font: 500 15px/1.2 var(--mono); font-variant-numeric: tabular-nums;");
    expect(rule(".landing .lede")).toContain("color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(LANDING_CSS).not.toContain("price-more");
    expect(LANDING_CSS).toContain(".landing .faq p { max-width: 40rem; margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.6 var(--font);");
  });

  it("divides the questions with hairlines, none above the first, and turns a faint chevron", () => {
    expect(rule(".landing .faq details + details")).toContain("border-top: 1px solid var(--hairline);");
    expect(LANDING_CSS).not.toContain(".landing .faq details {");
    expect(rule(".landing .faq summary")).toContain("min-height: 56px; padding: var(--space-sm) 0; color: var(--fg); font: 600 17px/1.3 var(--font);");
    expect(rule(".landing .faq summary::after")).toContain("border-right: 2px solid var(--faint); border-bottom: 2px solid var(--faint); transform: rotate(45deg); transition: transform var(--dur-base) var(--ease);");
    expect(rule(".landing .faq p")).toContain("max-width: 40rem; margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.6 var(--font);");
    expect(rule(".landing .faq summary:focus-visible")).toContain("outline: 2px solid var(--fg);");
  });

  it("puts the footer on a full-width sunken area with 48px of padding, muted links and a faint lost-guest line", () => {
    const footer = ":is(body.landing, body.info) > footer";
    expect(rule(footer)).toContain("padding: 48px var(--pad) calc(48px + env(safe-area-inset-bottom));");
    expect(rule(footer)).toContain("border-top: 1px solid var(--hairline); background: var(--surface-2);");
    expect(rule(`${footer} a:not(.wordmark)`)).toContain("color: var(--muted); font: 600 15px/1 var(--font);");
    expect(LANDING_CSS).toContain(`@media (hover: hover) { ${footer} a:not(.wordmark):hover { color: var(--fg); } }`);
    expect(rule(`${footer} small`)).toContain("color: var(--faint); font: 400 13px/1.5 var(--font);");
  });

  it("gives the phone sticky bar blurred material and a hairline top edge, padded for the safe area", () => {
    expect(rule("  .sticky-bar:not([hidden])")).toContain("padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline);");
  });
});
