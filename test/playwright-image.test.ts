import { describe, expect, it } from "vitest";
import LOCK_SOURCE from "../package-lock.json?raw";

const WORKFLOWS = import.meta.glob<string>("../.github/workflows/*.yml", { query: "?raw", import: "default", eager: true });

const IMAGE = /mcr\.microsoft\.com\/playwright:v([^\s-]+)-noble/g;
const WORKFLOWS_RUNNING_THE_SUITE = ["../.github/workflows/ci.yml", "../.github/workflows/e2e-scheduled.yml"];

function lockedPlaywrightVersion(lockSource: string): string {
  return JSON.parse(lockSource).packages["node_modules/@playwright/test"].version;
}

function mismatchedImages(files: Record<string, string>, version: string): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    [...source.matchAll(IMAGE)].filter((match) => match[1] !== version).map((match) => `${file}: ${match[0]}`),
  );
}

describe("the Playwright Docker image in workflows", () => {
  const version = lockedPlaywrightVersion(LOCK_SOURCE);

  it("is named by every workflow that runs the e2e suite", () => {
    for (const file of WORKFLOWS_RUNNING_THE_SUITE) {
      expect(WORKFLOWS[file], file).toContain(`mcr.microsoft.com/playwright:v${version}-noble`);
    }
  });

  it("is named by every workflow that runs Playwright, including the builder and fixer", () => {
    const runningPlaywright = Object.keys(WORKFLOWS).filter((file) => WORKFLOWS[file]?.includes("npx playwright test"));
    expect(runningPlaywright).toEqual(expect.arrayContaining(["../.github/workflows/builder.yml", "../.github/workflows/fixer.yml"]));
    for (const file of runningPlaywright) {
      expect(WORKFLOWS[file], file).toContain(`mcr.microsoft.com/playwright:v${version}-noble`);
    }
  });

  it("matches the @playwright/test version in package-lock.json", () => {
    expect(mismatchedImages(WORKFLOWS, version)).toEqual([]);
  });

  it("flags an image left behind after a Playwright upgrade", () => {
    const files = { "x.yml": "    container:\n      image: mcr.microsoft.com/playwright:v1.0.0-noble" };
    expect(mismatchedImages(files, "1.0.1")).toEqual(["x.yml: mcr.microsoft.com/playwright:v1.0.0-noble"]);
  });

  it("runs the whole suite when a workflow that runs it changes", () => {
    const pattern = WORKFLOWS["../.github/workflows/ci.yml"]?.match(/grep -qE '([^']+)' <<<"\$changed"/)?.[1] ?? "";
    expect(pattern).not.toBe("");
    const fullSuite = new RegExp(pattern, "m");
    for (const file of WORKFLOWS_RUNNING_THE_SUITE) {
      expect(fullSuite.test(file.replace("../", "")), file).toBe(true);
    }
  });

  it("leaves the suite's workflows without a browser install step", () => {
    for (const file of WORKFLOWS_RUNNING_THE_SUITE) {
      expect(WORKFLOWS[file], file).not.toMatch(/playwright install|install-deps|ms-playwright/);
    }
  });

  it("runs the builder's and fixer's bash steps with bash, which a container doesn't default to", () => {
    for (const file of ["../.github/workflows/builder.yml", "../.github/workflows/fixer.yml"]) {
      expect(WORKFLOWS[file], file).toContain("    defaults:\n      run:\n        shell: bash -e {0}\n");
    }
  });

  it("leaves every workflow without a browser install step or browser cache", () => {
    for (const [file, source] of Object.entries(WORKFLOWS)) {
      expect(source, file).not.toMatch(/playwright install|install-deps|ms-playwright/);
    }
  });
});
