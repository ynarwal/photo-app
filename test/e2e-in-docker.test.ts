import { describe, expect, it } from "vitest";
import { endOfReport, imageFor, partsAtOnce } from "../scripts/e2e-in-docker";

const GB = 1024 ** 3;

describe("partsAtOnce", () => {
  it.each([
    [2, 1],
    [8, 1],
    [10.9, 1],
    [11, 2],
    [20, 4],
    [24, 5],
    [64, 5],
  ])("with %f GB of memory for Docker runs %i at once", (memory, parts) => {
    expect(partsAtOnce(memory * GB)).toBe(parts);
  });
});

describe("imageFor", () => {
  it("picks the image for the installed version of Playwright", () => {
    const lock = JSON.stringify({ packages: { "node_modules/@playwright/test": { version: "1.65.2" } } });
    expect(imageFor(lock)).toBe("mcr.microsoft.com/playwright:v1.65.2-noble");
  });

  it("says what is wrong when Playwright isn't in the lock file", () => {
    expect(() => imageFor(JSON.stringify({ packages: {} }))).toThrow("package-lock.json doesn't have a version of @playwright/test.");
  });
});

describe("endOfReport", () => {
  it("keeps the counts and names, and leaves out each test's line and trace", () => {
    const log = "  ✓  1 e2e/a.spec.ts\n  1) e2e/b.spec.ts\n    Error: no\n  1 failed\n    e2e/b.spec.ts:3:1 › b\n  89 passed (2.7m)\n";
    expect(endOfReport(log)).toBe("  1 failed\n    e2e/b.spec.ts:3:1 › b\n  89 passed (2.7m)");
  });

  it("shows the last lines when the tests never started", () => {
    expect(endOfReport("Error: port in use")).toBe("Error: port in use");
  });
});
