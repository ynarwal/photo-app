import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";

describe("the builder's prompt", () => {
  it("asks for the specs that check computed styles when a change restyles something", () => {
    expect(BUILDER).toContain("When you change styles, also run the spec files that check them: grep `e2e/` for `toHaveCSS` and `getComputedStyle`");
    expect(BUILDER).toContain("updating an expected value only when the issue asks for the new look.");
  });
});
