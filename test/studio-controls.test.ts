import { expect, it } from "vitest";
import { servedStylesheet } from "../src";

const STYLESHEET_CSS = servedStylesheet().css;

function ruleFor(selector: string): string {
  const match = Array.from(STYLESHEET_CSS.matchAll(/([^{}@]+)\{([^}]*)\}/g)).find((m) => m[1]!.trim() === selector);
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[2]!;
}

it("makes buttons 44px rectangles with 3px corners in Albert Sans 600", () => {
  const base = ruleFor("button");
  expect(base).toContain("min-height: 44px;");
  expect(base).toContain("border-radius: var(--radius-button);");
  expect(base).toContain("font-size: 15px; font-weight: 600;");
  expect(base).toContain("padding: 0 18px;");
  expect(STYLESHEET_CSS).toContain("--radius-button: 3px; --radius-control: 8px;");
});

it("gives secondary buttons a raised Surface 1 key and danger buttons a 12% danger tint", () => {
  expect(ruleFor("button.secondary, button.copy, button.share")).toBe(" background: var(--raised); color: var(--fg); border-color: var(--hairline); box-shadow: var(--shadow-key); ");
  expect(ruleFor("button.danger")).toBe(" background: color-mix(in srgb, var(--danger-text) 12%, transparent); color: var(--danger-text); border-color: transparent; ");
  expect(ruleFor('button:disabled:not([aria-busy="true"])')).toContain("opacity: 0.38;");
});

it("keeps the host's Open event link readable on the Ink fill in both themes", () => {
  expect(ruleFor("body.host a.pill")).toBe(" color: var(--accent-fg); ");
});

it("rings focused text fields with ink at 10% on a Surface 1 fill", () => {
  const fields = 'input:not([type="checkbox"], [type="radio"], [type="file"]), textarea, select';
  expect(ruleFor(fields)).toContain("min-height: 52px;");
  expect(ruleFor(fields)).toContain("background: var(--raised);");
  expect(ruleFor(fields)).toContain("border: 1px solid var(--hairline-strong);");
  expect(ruleFor(`:is(${fields}):focus`)).toBe(" border-color: var(--accent); background: var(--raised); box-shadow: 0 0 0 4px color-mix(in srgb, var(--fg) 10%, transparent); ");
  expect(STYLESHEET_CSS).toContain("input:focus { outline: none; border-color: var(--accent); }");
});

it("draws switches as a 46 by 28 sunken track that turns live teal when on", () => {
  const track = ruleFor('input[role="switch"]');
  expect(track).toContain("width: 46px; height: 28px;");
  expect(track).toContain("border-radius: 999px;");
  expect(track).toContain("background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline-strong), var(--shadow-recess);");
  expect(ruleFor('input[role="switch"]::before')).toContain("width: 24px; height: 24px; border-radius: 50%; background: var(--switch-key);");
  expect(ruleFor('input[role="switch"]:checked')).toBe(" background: var(--switch-on); ");
});

it("leaves a focused switch or radio in a sheet its own colour", () => {
  const sheetFocus = Array.from(STYLESHEET_CSS.matchAll(/([^{}@]+)\{[^}]*background:[^}]*\}/g), (m) => m[1]!.trim()).filter((selector) => /^dialog\.sheet input.*:focus$/.test(selector));
  expect(sheetFocus).toEqual(['dialog.sheet input:where(:not([type="checkbox"], [type="radio"])):focus']);
});

it("gives bottom sheets 20px top corners, the sheet shadow and the sheet glide", () => {
  const sheet = ruleFor("dialog.sheet");
  expect(sheet).toContain("border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;");
  expect(sheet).toContain("background: var(--raised);");
  expect(sheet).toContain("box-shadow: var(--shadow-sheet);");
  expect(sheet).toContain("animation: sheet-up var(--dur-sheet) var(--ease-sheet);");
  expect(sheet).toContain("inset: auto 0 var(--keyboard, 0px) 0;");
  expect(sheet).toContain("max-height: calc(100vh - 40px); max-height: calc(var(--visible-height, 100dvh) - 40px);");
  expect(STYLESHEET_CSS).toContain("@supports not (height: 1dvh) { dialog.sheet { max-height: calc(100vh - 40px); } @media (max-width: 599px) { dialog.sheet { max-height: calc(100vh - 40px - env(safe-area-inset-top)); } } }");
  expect(ruleFor("dialog.sheet::backdrop")).toBe(" background: var(--scrim); ");
  expect(ruleFor("dialog.sheet::before, #delete-sheet::before")).toContain("width: 36px; height: 5px; margin-left: -18px; border-radius: 3px; background: var(--hairline-strong);");
  expect(STYLESHEET_CSS).toContain("@media (prefers-reduced-motion: reduce) { dialog.sheet, #delete-sheet { animation: sheet-fade var(--dur-sheet) ease-out; } }");
});

it("turns sheets into centred dialogs with Shadow 3 that fade in from 98% on wide screens", () => {
  const wide = STYLESHEET_CSS.slice(STYLESHEET_CSS.indexOf("@media (min-width: 600px) {\n  dialog.sheet::before"));
  expect(wide).toContain("max-width: 28rem; padding: var(--space-lg); border-radius: var(--radius-sheet); box-shadow: var(--shadow-3); animation: dialog-in var(--dur-base) var(--ease); }");
  expect(STYLESHEET_CSS).toContain("@keyframes dialog-in { from { opacity: 0; transform: scale(0.98); } }");
});

it("shows the toast as a blurred pill of toast material that rises as it fades in", () => {
  const toast = ruleFor("#toast");
  expect(toast).toContain("min-height: 44px;");
  expect(toast).toContain("background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font-size: 14px; font-weight: 600;");
  expect(toast).toContain("box-shadow: var(--shadow-2); animation: toast-in var(--dur-slow) var(--ease);");
  expect(STYLESHEET_CSS).toContain("@keyframes toast-in { from { opacity: 0; translate: 0 12px; } }");
  expect(STYLESHEET_CSS).toContain("@media (prefers-reduced-motion: reduce) { #toast { animation: toast-fade var(--dur-slow) ease-out; } }");
});
