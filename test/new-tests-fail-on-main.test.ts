import { describe, expect, it } from "vitest";
import { checkNewTests, readVitestReport, testHelpers, type Git, type MainRun } from "../scripts/new-tests-fail-on-main";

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
