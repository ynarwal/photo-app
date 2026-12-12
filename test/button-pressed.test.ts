import { expect, it } from "vitest";
import { STYLESHEET_CSS } from "../src/pages/styles";

function rulesFor(selectorPart: string): string[] {
  const rules = Array.from(STYLESHEET_CSS.matchAll(/([^{}@]+)\{([^}]*)\}/g));
  return rules.filter((m) => m[1]!.includes(selectorPart)).map((m) => m[2]!);
}

it("darkens primary buttons to Wrapper Cobalt Deep and scales them when pressed", () => {
  const rule = rulesFor(":where(button):active").join();
  expect(rule).toContain("background: var(--wrapper-cobalt-deep)");
  expect(rule).toContain("transform: scale(0.97)");
});

it("keeps the base pressed rule weaker than any button style that sets its own background", () => {
  expect(STYLESHEET_CSS).not.toMatch(/(^|\n)button:not\([^{]*\):active/);
  const ghostSelectors = [".welcome button {", ".hero-tabs button {", "dialog.sheet button.sheet-close {", "dialog.sheet button.text {", "body.host .appbar button {"];
  for (const selector of ghostSelectors) {
    expect(STYLESHEET_CSS).toContain(selector);
  }
  expect(rulesFor("dialog.sheet button:not(.sheet-close, .text, .secondary, .danger):active").join()).toContain("--wrapper-cobalt-deep");
});

it("gives sheet secondary and danger buttons their subtle pressed fill, not cobalt", () => {
  expect(rulesFor("dialog.sheet button.secondary:active").join()).toContain("color-mix");
  expect(rulesFor("dialog.sheet button.danger:active").join()).toContain("color-mix");
});

it("gives secondary and danger buttons a subtle fill when pressed", () => {
  expect(rulesFor("button:is(.secondary, .copy, .share):active").join()).toContain("color-mix");
  expect(rulesFor("button.danger:active").join()).toContain("color-mix");
});

it("turns off the press motion with reduced motion", () => {
  const reduced = "@media (prefers-reduced-motion: reduce) { button { transition: none; } button:active { transform: none; } }";
  expect(STYLESHEET_CSS).toContain(reduced);
});
