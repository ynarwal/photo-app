import { describe, expect, it } from "vitest";
import { checkNewTests, E2E_SPECS, readPlaywrightReport, readVitestReport, testHelpers, type Git, type MainRun } from "../scripts/new-tests-fail-on-main";

const BASE = "abc123";

function fakeGit(changed: string[], options: { messages?: string; base?: string | null; files?: Record<string, string> } = {}): Git {
  const files: Record<string, string> = { ...Object.fromEntries(changed.map((file) => [file, ""])), ...options.files };
  return {
    mergeBase: () => (options.base === undefined ? BASE : options.base),
    changedFiles: () => changed,
    commitMessages: () => options.messages ?? "Add a thing\n",
    readFile: (path) => files[path] ?? null,
  };
}

function fakeRun(result: MainRun) {
  const calls: { base: string; testFiles: string[]; helperFiles: string[] }[] = [];
  const run = async (base: string, testFiles: string[], helperFiles: string[]) => {
    calls.push({ base, testFiles, helperFiles });
    return result;
  };
  return { run, calls };
}

describe("checking that new tests fail on main", () => {
  it("fails when the branch's new tests all pass on main", async () => {
    const { run, calls } = fakeRun({ kind: "passed" });
    const verdict = await checkNewTests(fakeGit(["src/index.ts", "test/upload.test.ts"]), run);
    expect(calls).toEqual([{ base: BASE, testFiles: ["test/upload.test.ts"], helperFiles: [] }]);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("test/upload.test.ts");
    expect(verdict.message).toContain("No-behaviour-change:");
  });

  it("passes when the new tests fail on main", async () => {
    const { run } = fakeRun({ kind: "failed" });
    const verdict = await checkNewTests(fakeGit(["migrations/0050_x.sql", "test/upload.test.ts"]), run);
    expect(verdict.exitCode).toBe(0);
  });

  it("only warns when the tests can't be run on main", async () => {
    const { run } = fakeRun({ kind: "broken", reason: "vitest wrote no report" });
    const verdict = await checkNewTests(fakeGit(["src/index.ts", "test/upload.test.ts"]), run);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("warning");
  });

  const skips: [string, Git][] = [
    ["origin/main isn't available", fakeGit(["src/index.ts", "test/a.test.ts"], { base: null })],
    ["no file under test/", fakeGit(["src/index.ts", "README.md"])],
    ["no file under src/ or migrations/", fakeGit(["test/a.test.ts", "scripts/seed.ts"])],
    ["No-behaviour-change: trailer", fakeGit(["src/index.ts", "test/a.test.ts"], { messages: "Tidy up\n\nNo-behaviour-change: only moves code\n" })],
  ];
  for (const [reason, git] of skips) {
    it(`skips without running anything when ${reason}`, async () => {
      const { run, calls } = fakeRun({ kind: "passed" });
      const verdict = await checkNewTests(git, run);
      expect(calls).toEqual([]);
      expect(verdict.exitCode).toBe(0);
      expect(verdict.message).toContain(reason);
    });
  }

  it("doesn't count a trailer with no reason", async () => {
    const { run, calls } = fakeRun({ kind: "passed" });
    await checkNewTests(fakeGit(["src/index.ts", "test/a.test.ts"], { messages: "Tidy\n\nNo-behaviour-change:\n" }), run);
    expect(calls).toHaveLength(1);
  });

  it("runs only test files that still exist, and copies the test/ helpers they import", async () => {
    const { run, calls } = fakeRun({ kind: "failed" });
    const files: Record<string, string> = {
      "test/stylesheet.ts": "",
      "test/regressions/1-x.test.ts": 'import { css } from "../stylesheet";\nimport { exports } from "cloudflare:workers";',
    };
    const git = fakeGit(["src/index.ts", "test/regressions/1-x.test.ts", "test/removed.test.ts"]);
    git.readFile = (path) => files[path] ?? null;
    await checkNewTests(git, run);
    expect(calls).toEqual([{ base: BASE, testFiles: ["test/regressions/1-x.test.ts"], helperFiles: ["test/stylesheet.ts"] }]);
  });
});

describe("finding test helpers", () => {
  it("follows relative imports within test/ and ignores the rest", () => {
    const files: Record<string, string> = {
      "test/a.test.ts": 'import { x } from "./helper";\nimport { y } from "../src/index";\nimport "./setup.ts";',
      "test/helper.ts": 'export { z } from "./deep/index";',
      "test/deep/index.ts": 'import { x } from "../helper";',
      "test/setup.ts": "",
      "src/index.ts": "",
    };
    const helpers = testHelpers(["test/a.test.ts"], (path) => files[path] ?? null);
    expect(helpers).toEqual(["test/helper.ts", "test/setup.ts", "test/deep/index.ts"]);
  });
});

describe("reading vitest's report", () => {
  const report = (statuses: string[], numTotalTests = statuses.length) =>
    JSON.stringify({ numTotalTests, testResults: statuses.map((status, i) => ({ name: `f${i}`, status })) });

  it("says passed only when every file ran and passed", () => {
    expect(readVitestReport(report(["passed", "passed"]), 2)).toEqual({ kind: "passed" });
    expect(readVitestReport(report(["passed", "failed"]), 2)).toEqual({ kind: "failed" });
  });

  it("calls it broken when vitest didn't run every file", () => {
    expect(readVitestReport(null, 1).kind).toBe("broken");
    expect(readVitestReport("not json", 1).kind).toBe("broken");
    expect(readVitestReport(report(["passed"]), 2).kind).toBe("broken");
    expect(readVitestReport(report(["passed"], 0), 1).kind).toBe("broken");
  });
});

describe("checking that new e2e specs fail on main", () => {
  it("fails, naming the specs, when they all pass on main", async () => {
    const { run, calls } = fakeRun({ kind: "passed" });
    const verdict = await checkNewTests(fakeGit(["src/index.ts", "e2e/upload.spec.ts", "e2e/regressions/1-x.spec.ts"]), run, E2E_SPECS);
    expect(calls).toEqual([{ base: BASE, testFiles: ["e2e/upload.spec.ts", "e2e/regressions/1-x.spec.ts"], helperFiles: [] }]);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("new-tests-fail-on-main --e2e:");
    expect(verdict.message).toContain("e2e/upload.spec.ts, e2e/regressions/1-x.spec.ts");
    expect(verdict.message).toContain("No-behaviour-change:");
  });

  it("passes when the specs fail on main", async () => {
    const { run, calls } = fakeRun({ kind: "failed" });
    const verdict = await checkNewTests(fakeGit(["src/index.ts", "e2e/upload.spec.ts"]), run, E2E_SPECS);
    expect(calls).toHaveLength(1);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("--e2e: ok");
  });

  it("only warns when the run on main breaks", async () => {
    const { run } = fakeRun({ kind: "broken", reason: "Timed out waiting 120000ms from config.webServer." });
    const verdict = await checkNewTests(fakeGit(["src/index.ts", "e2e/upload.spec.ts"]), run, E2E_SPECS);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("--e2e: warning");
    expect(verdict.message).toContain("config.webServer");
  });

  const skips: [string, Git][] = [
    ["origin/main isn't available", fakeGit(["src/index.ts", "e2e/a.spec.ts"], { base: null })],
    ["no file under e2e/", fakeGit(["src/index.ts", "test/a.test.ts"])],
    ["no e2e spec file was added or changed", fakeGit(["src/index.ts", "e2e/worker.ts"])],
    ["test-only change", fakeGit(["e2e/a.spec.ts"])],
    ["No-behaviour-change: trailer", fakeGit(["src/index.ts", "e2e/a.spec.ts"], { messages: "Tidy up\n\nNo-behaviour-change: only renames a class\n" })],
  ];
  for (const [reason, git] of skips) {
    it(`skips e2e specs without running anything when ${reason}`, async () => {
      const { run, calls } = fakeRun({ kind: "passed" });
      const verdict = await checkNewTests(git, run, E2E_SPECS);
      expect(calls).toEqual([]);
      expect(verdict.exitCode).toBe(0);
      expect(verdict.message).toContain("new-tests-fail-on-main --e2e: skipped");
      expect(verdict.message).toContain(reason);
    });
  }

  it("ignores a deleted spec", async () => {
    const { run, calls } = fakeRun({ kind: "failed" });
    const git = fakeGit(["src/index.ts", "e2e/kept.spec.ts", "e2e/deleted.spec.ts"]);
    git.readFile = (path) => (path === "e2e/kept.spec.ts" ? "" : null);
    await checkNewTests(git, run, E2E_SPECS);
    expect(calls).toEqual([{ base: BASE, testFiles: ["e2e/kept.spec.ts"], helperFiles: [] }]);
  });

  it("copies the e2e/ helpers the specs import, and nothing outside e2e/", async () => {
    const { run, calls } = fakeRun({ kind: "failed" });
    const files: Record<string, string> = {
      "e2e/regressions/2-x.spec.ts": 'import { expect, test } from "../test";\nimport { signedInHost } from "./helpers";\nimport { renderEvent } from "../../src/pages/event";',
      "e2e/regressions/helpers.ts": 'import type { Browser } from "@playwright/test";\nimport { BASE_URL, runSql } from "../worker";',
      "e2e/test.ts": 'import { expect, test as base } from "@playwright/test";',
      "e2e/worker.ts": 'import { execFileSync } from "node:child_process";',
      "src/pages/event.ts": "",
    };
    const git = fakeGit(["src/pages/event.ts", "e2e/regressions/2-x.spec.ts"]);
    git.readFile = (path) => files[path] ?? null;
    await checkNewTests(git, run, E2E_SPECS);
    expect(calls).toEqual([
      { base: BASE, testFiles: ["e2e/regressions/2-x.spec.ts"], helperFiles: ["e2e/test.ts", "e2e/regressions/helpers.ts", "e2e/worker.ts"] },
    ]);
  });
});

describe("reading Playwright's report", () => {
  const report = (stats: Record<string, number>, specs = 1, errors: { message?: string }[] = []) =>
    JSON.stringify({ suites: Array.from({ length: specs }, (_, i) => ({ file: `s${i}.spec.ts` })), errors, stats });

  it("says passed only when every spec ran and no test failed", () => {
    expect(readPlaywrightReport(report({ expected: 3, unexpected: 0, flaky: 0, skipped: 1 }, 2), 2)).toEqual({ kind: "passed" });
    expect(readPlaywrightReport(report({ expected: 2, unexpected: 1, flaky: 0 }, 2), 2)).toEqual({ kind: "failed" });
    expect(readPlaywrightReport(report({ expected: 0, unexpected: 0, flaky: 1 }), 1)).toEqual({ kind: "failed" });
  });

  it("calls it broken when Playwright didn't run every spec", () => {
    expect(readPlaywrightReport(null, 1).kind).toBe("broken");
    expect(readPlaywrightReport("not json", 1).kind).toBe("broken");
    expect(readPlaywrightReport(report({ expected: 1 }), 2).kind).toBe("broken");
    expect(readPlaywrightReport(report({ expected: 0, unexpected: 0, skipped: 2 }), 1).kind).toBe("broken");
  });

  it("calls it broken, with the first error line, when Playwright reports a setup error", () => {
    const serverNeverStarted = report({ expected: 0, unexpected: 0 }, 0, [{ message: "Error: Timed out waiting 120000ms from config.webServer.\n    at stack" }]);
    expect(readPlaywrightReport(serverNeverStarted, 1)).toEqual({ kind: "broken", reason: "Error: Timed out waiting 120000ms from config.webServer." });
    expect(readPlaywrightReport(report({ expected: 1, unexpected: 0 }, 1, [{}]), 1).kind).toBe("broken");
  });
});
