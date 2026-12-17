import { describe, expect, it } from "vitest";
import { wordmark } from "../src/core/html";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

function rule(selector: string): string {
  const start = LANDING_CSS.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  return LANDING_CSS.slice(start, LANDING_CSS.indexOf("}", start) + 1);
}

describe("landing pricing, questions, closing and footer in Studio", () => {
  it("puts the footer's wordmark first, before the three links", () => {
    expect(landingPage(false)).toContain(`<footer>${wordmark()}<a href="/demo">Sample event</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>`);
    expect(landingPage(false)).not.toContain("<footer><b>");
  });

  it("closes on the ground with no cobalt band", () => {
    const closingRules = LANDING_CSS.split("\n").filter((line) => line.includes(".closing"));
    expect(closingRules.length).toBeGreaterThan(0);
    for (const line of closingRules) expect(line).not.toContain("--wrapper-cobalt");
    expect(rule(".landing .closing")).toContain("background: var(--bg); color: var(--fg); text-align: center;");
    expect(rule(".landing main .closing h2")).toContain("margin: 0 0 32px; color: var(--fg); font: 600 clamp(36px, 5vw, 72px)/0.96 var(--font); letter-spacing: -0.045em;");
  });

  it("makes the closing and sticky bar buttons large primary and secondary buttons", () => {
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta")).toContain("min-height: 52px; padding: 0 24px; border: 1px solid var(--accent); border-radius: 14px; background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font);");
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta.ghost")).toContain("border-color: var(--hairline); background: var(--surface-2); color: var(--fg);");
    expect(rule(".landing :is(.closing, .sticky-bar) a.cta:focus-visible")).toContain("outline: 2px solid var(--fg);");
  });

  it("sets the prices in one raised panel with mono figures", () => {
    expect(rule(".landing .price-list")).toContain("border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline);");
    expect(rule(".landing .price-list li")).toContain("min-height: 56px; padding: 16px 20px; color: var(--fg); font: 500 15px/1.2 var(--font);");
    expect(rule(".landing .price-list li + li")).toContain("border-top: 1px solid var(--hairline);");
    expect(rule(".landing .price-list .price")).toContain("color: var(--fg); font: 500 15px/1.2 var(--mono); font-variant-numeric: tabular-nums;");
    expect(rule(".landing .pricing > p")).toContain("color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(rule(".landing .pricing > :is(.price-features, .price-note)")).toContain("color: var(--muted); font: 400 13px/1.45 var(--font);");
  });

  it("divides the questions with hairlines, none above the first, and turns a faint chevron", () => {
    expect(rule(".landing .faq details + details")).toContain("border-top: 1px solid var(--hairline);");
    expect(LANDING_CSS).not.toContain(".landing .faq details {");
    expect(rule(".landing .faq summary")).toContain("min-height: 56px; padding: var(--space-sm) 0; color: var(--fg); font: 550 17px/1.3 var(--font);");
    expect(rule(".landing .faq summary::after")).toContain("border-right: 2px solid var(--faint); border-bottom: 2px solid var(--faint); transform: rotate(45deg); transition: transform var(--dur-base) var(--ease);");
    expect(rule(".landing .faq p")).toContain("max-width: 40rem; margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font);");
    expect(rule(".landing .faq summary:focus-visible")).toContain("outline: 2px solid var(--fg);");
  });

  it("puts the footer under a hairline with 48px above, muted links and a faint lost-guest line", () => {
    expect(rule("body.landing > footer")).toContain("margin-top: 48px;");
    expect(rule("body.landing > footer")).toContain("border-top: 1px solid var(--hairline);");
    expect(rule("body.landing > footer a")).toContain("color: var(--muted); font: 500 14px/1 var(--font);");
    expect(LANDING_CSS).toContain("@media (hover: hover) { body.landing > footer a:hover { color: var(--fg); } }");
    expect(rule("body.landing > footer small")).toContain("color: var(--faint); font: 400 13px/1.45 var(--font);");
  });

  it("gives the phone sticky bar blurred material and a hairline top edge, padded for the safe area", () => {
    expect(rule("  .sticky-bar:not([hidden])")).toContain("padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline);");
  });
});
