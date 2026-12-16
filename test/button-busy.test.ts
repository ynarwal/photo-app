import { expect, it } from "vitest";
import { servedStylesheet } from "../src";

const STYLESHEET_CSS = servedStylesheet().css;

it("shows a spinner and hides the icon on a busy button", () => {
  expect(STYLESHEET_CSS).toContain('button[aria-busy="true"] svg { display: none; }');
  expect(STYLESHEET_CSS).toMatch(/button\[aria-busy="true"\]::before \{[^}]*animation: spin/);
});
