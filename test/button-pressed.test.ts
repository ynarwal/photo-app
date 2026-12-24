import { expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { MARKETING_CSS } from "../src/pages/stylesheet";

const STYLESHEET_CSS = servedStylesheet().css + MARKETING_CSS;

function rulesFor(selectorPart: string): string[] {
  const rules = Array.from(STYLESHEET_CSS.matchAll(/([^{}@]+)\{([^}]*)\}/g));
  return rules.filter((m) => m[1]!.includes(selectorPart)).map((m) => m[2]!);
}

it("mixes primary buttons 12% toward the ground when pressed", () => {
  expect(rulesFor(":where(button):active").join()).toContain("background: color-mix(in srgb, var(--accent) 88%, var(--bg))");
});

it("keeps the base pressed rule weaker than any button style that sets its own background", () => {
  expect(STYLESHEET_CSS).not.toMatch(/(^|\n)button:not\([^{]*\):active/);
  const ghostSelectors = [".welcome button {", ".landing .tour-pause {", "dialog.sheet button.sheet-close {", "dialog.sheet button.text {", "body.host .appbar button {"];
  for (const selector of ghostSelectors) {
    expect(STYLESHEET_CSS).toContain(selector);
  }
  expect(rulesFor("dialog.sheet button:not(.sheet-close, .text, .secondary, .danger):active").join()).toContain("background: color-mix(in srgb, var(--accent) 88%, var(--bg))");
});

it("gives sheet secondary and danger buttons their subtle pressed fill, not cobalt", () => {
  expect(rulesFor("dialog.sheet button.secondary:active").join()).toContain("color-mix");
  expect(rulesFor("dialog.sheet button.danger:active").join()).toContain("color-mix");
});

it("gives secondary and danger buttons a subtle fill when pressed", () => {
  expect(rulesFor("button:is(.secondary, .copy, .share):active").join()).toContain("color-mix");
  expect(rulesFor("button.danger:active").join()).toContain("color-mix");
});

it("scales pressed buttons only when the user allows motion", () => {
  const motionOnly = "@media (prefers-reduced-motion: no-preference) { button { transition: transform 0.1s, background-color 0.1s; } :where(button):active { transform: scale(0.97); } }";
  expect(STYLESHEET_CSS).toContain(motionOnly);
  const rest = STYLESHEET_CSS.replace(motionOnly, "");
  const buttonPressRules = Array.from(rest.matchAll(/([^{}@]+)\{([^}]*)\}/g)).filter((m) => /button[^,]*:active/.test(m[1]!));
  for (const [, selector, body] of buttonPressRules) {
    expect(body, selector).not.toContain("transform");
  }
});
