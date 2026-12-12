import { expect, it } from "vitest";
import { STYLESHEET_CSS } from "../src/pages/styles";

function rulesFor(selectorPart: string): string[] {
  const rules = Array.from(STYLESHEET_CSS.matchAll(/([^{}@]+)\{([^}]*)\}/g));
  return rules.filter((m) => m[1]!.includes(selectorPart)).map((m) => m[2]!);
}

it("darkens primary buttons to Wrapper Cobalt Deep and scales them when pressed", () => {
  const rule = rulesFor(":not(:is(.secondary, .copy, .share, .danger, .like, .star, .open, .tab, .chip, .extend-soon, .view-pending, .cover-empty, .change-cover, .copy-row)):active").join();
  expect(rule).toContain("background: var(--wrapper-cobalt-deep)");
  expect(rule).toContain("transform: scale(0.97)");
});

it("does not press chips and other non-primary buttons to cobalt", () => {
  const selector = STYLESHEET_CSS.match(/(button:not\(:is\([^)]*\)\):active)\s*\{/)![1]!;
  for (const name of ["chip", "extend-soon", "view-pending", "cover-empty", "change-cover", "copy-row"]) {
    expect(selector).toContain("." + name);
  }
});

it("gives secondary and danger buttons a subtle fill when pressed", () => {
  expect(rulesFor("button:is(.secondary, .copy, .share):active").join()).toContain("color-mix");
  expect(rulesFor("button.danger:active").join()).toContain("color-mix");
});

it("turns off the press motion with reduced motion", () => {
  const reduced = "@media (prefers-reduced-motion: reduce) { button { transition: none; } button:active { transform: none; } }";
  expect(STYLESHEET_CSS).toContain(reduced);
});
