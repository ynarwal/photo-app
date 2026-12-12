import { expect, it } from "vitest";
import { STYLESHEET_CSS } from "../src/pages/styles";

it("shows a spinner and hides the icon on a busy button", () => {
  expect(STYLESHEET_CSS).toContain('button[aria-busy="true"] svg { display: none; }');
  expect(STYLESHEET_CSS).toMatch(/button\[aria-busy="true"\]::before \{[^}]*animation: spin/);
});
