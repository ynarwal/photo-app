import { describe, expect, it } from "vitest";

const E2E_FILES = import.meta.glob<string>("../e2e/**/*.ts", { query: "?raw", import: "default", eager: true });
const CONFIG = import.meta.glob<string>("../playwright.config.ts", { query: "?raw", import: "default", eager: true });
const SLEEP = /\bwaitForTimeout\s*\(/;

function sleepingLines(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([path, text]) =>
    text
      .split("\n")
      .map((line, index) => ({ line, at: `${path.replace(/^\.\.\//, "")}:${index + 1}` }))
      .filter(({ line }) => SLEEP.test(line))
      .map(({ at }) => at),
  );
}

describe("e2e specs", () => {
  it("flag a fixed sleep with its file and line", () => {
    const files = {
      "../e2e/sleepy.spec.ts": 'await page.goto("/");\nawait page.waitForTimeout(500);',
      "../e2e/host.spec.ts": "await host.waitForTimeout (100);",
      "../e2e/awake.spec.ts": 'await expect(page.locator("#viewer")).toBeVisible();\nawait page.clock.runFor(500);',
    };
    expect(sleepingLines(files)).toEqual(["e2e/sleepy.spec.ts:2", "e2e/host.spec.ts:1"]);
  });

  it("wait on an element, a response or page.clock, never a fixed sleep", () => {
    expect(Object.keys(E2E_FILES).length).toBeGreaterThan(10);
    expect(sleepingLines(E2E_FILES)).toEqual([]);
  });

  it("run with reduced motion unless a spec opts out", () => {
    const config = CONFIG["../playwright.config.ts"]!;
    expect(config).toMatch(/use:\s*\{[^}]*reducedMotion:\s*"reduce"/);
  });
});
