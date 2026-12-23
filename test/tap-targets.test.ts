import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

// DESIGN.md: tap targets are at least 44 by 44px. A rule may shrink a button only with a reason here.
const ALLOWED: Record<string, string> = {
  "button.open": "a grid tile: the square photo is the target, far bigger than 44px",
  ".uploading button.local": "an uploading tile: the square photo is the target, far bigger than 44px",
  "button.view-pending": "wraps a 56px photo thumbnail, which sets its size",
  ":where(body.host, #edit-event) dialog.sheet button.tile": "a square photo tile in a sheet, sized by its grid column",
  ".pack-fan button.event-card": "a card in the pack's fan: a quarter of the fan wide with its picture, over 44px at every width",
  ".present button.wrapping": "covers the whole present, so the present is the target",
  ".landing .sender-photos button": "a square photo in the landing demo's picker, sized by its grid column",
};

const MIN_TARGET_PX = 44;
const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

type Rule = { selector: string; declarations: string };

function rulesOf(css: string): Rule[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  for (const [, selectors = "", declarations = ""] of withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(/,(?![^(]*\))/)) rules.push({ selector: selector.trim(), declarations });
  }
  return rules;
}

// The last compound selector names the element the rule styles; "#a button span" styles a span.
function targetsButton(selector: string): boolean {
  const compounds = selector.split(/\s*[\s>+~]\s*/).filter(Boolean);
  const last = compounds[compounds.length - 1] ?? "";
  const isPseudoElement = last.includes("::");
  return /^(:where\()?button\b/.test(last) && !isPseudoElement;
}

function pxValue(declarations: string, property: string): number | undefined {
  const match = new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*(\\d+(?:\\.\\d+)?)(px)?\\s*(?:!important\\s*)?(?:;|$)`).exec(declarations);
  if (!match) return undefined;
  const isUnitless = match[2] === undefined;
  if (isUnitless && Number(match[1]) !== 0) return undefined;
  return Number(match[1]);
}

export function shrunkenButtons(css: string): string[] {
  const found: string[] = [];
  for (const rule of rulesOf(css)) {
    if (!targetsButton(rule.selector)) continue;
    const minHeight = pxValue(rule.declarations, "min-height");
    const height = pxValue(rule.declarations, "height");
    const isShrunk = (minHeight !== undefined && minHeight < MIN_TARGET_PX) || (height !== undefined && height < MIN_TARGET_PX);
    if (isShrunk) found.push(rule.selector);
  }
  return found;
}

// Host, landing and book pages inline their own CSS, so read every source file rather than the shared stylesheet.
function shrunkenButtonsInSource(): string[] {
  const templates = Object.values(SOURCE_FILES).flatMap((source) => [...source.matchAll(/`([^`]*)`/g)].map((match) => match[1] ?? ""));
  return templates.flatMap((template) => shrunkenButtons(template.replace(/\$\{[^}]*\}/g, "")));
}

it("keeps every button in the site's CSS at least 44px tall unless it is allowlisted with a reason", () => {
  const unexplained = shrunkenButtonsInSource().filter((selector) => !(selector in ALLOWED));
  expect(unexplained).toEqual([]);
});

it("reads the shared stylesheet the site serves", async () => {
  const html = await (await exports.default.fetch("https://example.com/login")).text();
  const link = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(html);
  const served = await (await exports.default.fetch(`https://example.com${link![1]}`)).text();
  const flagged = shrunkenButtonsInSource();
  expect(shrunkenButtons(served).filter((selector) => !flagged.includes(selector))).toEqual([]);
});

it("names the welcome note button from #1405 that shrank to 16px", () => {
  const css = ".welcome.one-line button { min-height: 0; padding: 0 8px; line-height: 16px; }";
  expect(shrunkenButtons(css)).toEqual([".welcome.one-line button"]);
});

it("catches a fixed height under 44px, inside media queries too", () => {
  const css = "@media (max-width: 400px) { #bar button.small { height: 32px; } }";
  expect(shrunkenButtons(css)).toEqual(["#bar button.small"]);
});

it("ignores buttons kept at 44px, icons inside buttons and pseudo-elements", () => {
  const css = [
    "button { min-height: 44px; }",
    "button.big { height: 48px; }",
    "#viewer button svg { width: 22px; height: 22px; }",
    "button[aria-busy=\"true\"]::before { width: 14px; height: 14px; }",
    "button.icon { line-height: 16px; }",
  ].join("\n");
  expect(shrunkenButtons(css)).toEqual([]);
});

it("keeps the allowlist to selectors that still exist, so stale reasons don't pile up", () => {
  const flagged = shrunkenButtonsInSource();
  const stale = Object.keys(ALLOWED).filter((selector) => !flagged.includes(selector));
  expect(stale).toEqual([]);
});
