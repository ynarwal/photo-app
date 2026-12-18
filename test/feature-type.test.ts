import { describe, expect, it } from "vitest";
import { CHALLENGE_SECTION_CSS, CHALLENGE_STRIP_CSS } from "../src/features/challenges/views";
import { GUESTBOOK_CSS } from "../src/features/guestbook/views";
import { MESSAGES_CSS } from "../src/features/messages/views";
import { PHOTO_REVIEW_CSS } from "../src/features/photo-review/views";

const FEATURE_FILES = import.meta.glob<string>("../src/features/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

function ruleFor(css: string, selector: string): string {
  const rule = css.split("\n").find((line) => line.startsWith(`${selector} {`));
  expect(rule, selector).toBeDefined();
  return rule ?? "";
}

describe("feature type in Studio", () => {
  it("uses the Wrapper font nowhere in src/features", () => {
    expect(Object.keys(FEATURE_FILES).length).toBeGreaterThan(0);
    for (const [path, source] of Object.entries(FEATURE_FILES)) {
      expect(source, path).not.toContain("--font-wrapper");
    }
  });

  it("sets the challenges and messages headings in Label type, Ink 2", () => {
    const LABEL = "color: var(--muted); font: 550 13px/1.2 var(--font); letter-spacing: -0.003em;";
    expect(ruleFor(CHALLENGE_STRIP_CSS, "#challenges h2")).toContain(LABEL);
    const HOST_LABEL = "color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal;";
    expect(ruleFor(CHALLENGE_SECTION_CSS, "#challenges .suggestions .label")).toContain(HOST_LABEL);
    expect(ruleFor(MESSAGES_CSS, "#messages-sheet .msg h3")).toContain(HOST_LABEL);
  });

  it("sets the guestbook heading in Title type", () => {
    expect(ruleFor(GUESTBOOK_CSS, "#guestbook h2")).toContain("font: 600 20px/1.2 var(--font); letter-spacing: -0.02em;");
  });

  it("draws the held stamp as a badge", () => {
    expect(ruleFor(PHOTO_REVIEW_CSS, ".held-photo .held-stamp")).toContain("height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono);");
  });

  it("sets none of them in uppercase", () => {
    const rules = [
      ruleFor(CHALLENGE_STRIP_CSS, "#challenges h2"),
      ruleFor(CHALLENGE_SECTION_CSS, "#challenges .suggestions .label"),
      ruleFor(MESSAGES_CSS, "#messages-sheet .msg h3"),
      ruleFor(GUESTBOOK_CSS, "#guestbook h2"),
      ruleFor(PHOTO_REVIEW_CSS, ".held-photo .held-stamp"),
    ];
    for (const rule of rules) expect(rule).not.toContain("uppercase");
  });
});
