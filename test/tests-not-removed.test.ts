import { describe, expect, it } from "vitest";
import { checkTestsNotRemoved, countSource, isTestFile, type Files, type Git } from "../scripts/tests-not-removed";

const BASE = "abc123";

const TWO_TESTS = ['it("a", () => {', "  expect(1).toBe(1);", "  expect(2).toBe(2);", "});", 'test("b", () => expect(3).toBe(3));'].join("\n");

// Built at run time so this file's own source doesn't count as adding skips.
function skipped(fn: string, kind: string): string {
  return `${fn}.${kind}("x", () => {});`;
}

function fakeGit(main: Files, branch: Files, options: { messages?: string; base?: string | null } = {}): Git {
  return {
    mergeBase: () => (options.base === undefined ? BASE : options.base),
    commitMessages: () => options.messages ?? "Add a thing\n",
    filesAt: () => main,
    workingTreeFiles: () => branch,
  };
}

describe("counting tests and assertions", () => {
  it("counts it( and test( cases, with their .each forms, and expect( calls", () => {
    const source = [
      TWO_TESTS,
      'it.each([1, 2])("c %i", (n) => expect(n).toBeTruthy());',
      'test.each`a`("d", () => {});',
      'test.describe("group", () => {});',
      'const ok = TRAILER.test(text) && submit(form) && expectations(x);',
    ].join("\n");
    expect(countSource(source)).toEqual({ tests: 4, expects: 4, skips: 0 });
  });

  it("counts skip, only, todo and fixme calls apart from test cases", () => {
    const source = [skipped("it", "skip"), skipped("test", "only"), skipped("it", "todo"), skipped("test", "fixme"), skipped("describe", "skip")].join("\n");
    expect(countSource(source)).toEqual({ tests: 0, expects: 0, skips: 5 });
  });

  it("looks only at vitest and playwright test files", () => {
    expect(isTestFile("test/upload.test.ts")).toBe(true);
    expect(isTestFile("test/regressions/1-x.test.tsx")).toBe(true);
    expect(isTestFile("e2e/privacy.spec.ts")).toBe(true);
    expect(isTestFile("e2e/regressions/2-y.spec.ts")).toBe(true);
    expect(isTestFile("test/apply-migrations.ts")).toBe(false);
    expect(isTestFile("e2e/worker.ts")).toBe(false);
    expect(isTestFile("src/upload.test.ts")).toBe(false);
  });
});

describe("checking that a branch doesn't remove tests", () => {
  it("passes when nothing changed", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS }, { "test/a.test.ts": TWO_TESTS }));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("ok");
  });

  it("fails when a test case is deleted, naming the file", () => {
    const fewer = 'it("a", () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});';
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS, "test/b.test.ts": TWO_TESTS }, { "test/a.test.ts": fewer, "test/b.test.ts": TWO_TESTS }));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("test/a.test.ts");
    expect(verdict.message).not.toContain("test/b.test.ts");
    expect(verdict.message).toContain("Tests-removed:");
  });

  it("fails when an expect( call is deleted", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "e2e/a.spec.ts": TWO_TESTS }, { "e2e/a.spec.ts": TWO_TESTS.replace("  expect(2).toBe(2);\n", "") }));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("e2e/a.spec.ts");
  });

  it("fails when a whole test file is deleted", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS, "test/gone.test.ts": TWO_TESTS }, { "test/a.test.ts": TWO_TESTS }));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("test/gone.test.ts");
  });

  it("fails when a skip is added even though more tests are added too", () => {
    const branch = `${TWO_TESTS}\n${TWO_TESTS}\n${skipped("it", "skip")}`;
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS }, { "test/a.test.ts": branch }));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("test/a.test.ts");
  });

  it("passes when tests move from one file to another", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": `${TWO_TESTS}\n${TWO_TESTS}` }, { "test/a.test.ts": TWO_TESTS, "test/b.test.ts": TWO_TESTS }));
    expect(verdict.exitCode).toBe(0);
  });

  it("ignores files that aren't test files", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS, "test/helper.ts": TWO_TESTS }, { "test/a.test.ts": TWO_TESTS }));
    expect(verdict.exitCode).toBe(0);
  });

  it("passes and prints the reason when a commit has a Tests-removed: trailer", () => {
    const messages = "Remove the old upload page\n\nTests-removed: the old upload page is gone\n";
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS }, {}, { messages }));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("the old upload page is gone");
  });

  it("doesn't count a trailer with no reason", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS }, {}, { messages: "Tidy\n\nTests-removed:\n" }));
    expect(verdict.exitCode).toBe(1);
  });

  it("only warns when origin/main or the merge base isn't available", () => {
    const verdict = checkTestsNotRemoved(fakeGit({ "test/a.test.ts": TWO_TESTS }, {}, { base: null }));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("origin/main isn't available");
  });
});
