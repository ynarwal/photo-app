import { describe, expect, it } from "vitest";
import { checkUnpinnedChanges, importsOf, isSameCode, testsReaching, type Files, type Git, type RunTests } from "../scripts/unpinned-changes";

const BASE = "abc123";
const LIMIT_FILE = "src/features/plans/photo-limit/queries.ts";
const LIMIT_ON_MAIN = 'export const COUNT = "COUNT(*)";\n';
const LIMIT_ON_BRANCH = 'export const COUNT = "COUNT(*) + 9 * COUNT(starred_at)";\n';

function fileDiff(path: string, added: string[], options: { isNew?: boolean } = {}): string {
  return [`diff --git a/${path} b/${path}`, options.isNew ? "--- /dev/null" : `--- a/${path}`, `+++ b/${path}`, `@@ -1,1 +1,${added.length} @@`, ...added.map((line) => `+${line}`)].join("\n");
}

function fakeGit(diff: string, onMain: Record<string, string>, messages = "Count highlights as ten photos\n"): Git {
  return {
    mergeBase: () => BASE,
    commitMessages: () => messages,
    diff: () => diff,
    fileAt: (_base, path) => onMain[path] ?? null,
  };
}

function fakeFiles(tree: Record<string, string>): Files {
  return {
    read: (path) => tree[path] ?? null,
    write: (path, text) => {
      tree[path] = text;
    },
    testDirectory: () => Object.keys(tree).filter((path) => path.startsWith("test/")),
  };
}

// A test that fails when the limit file holds main's copy, as a test that pins the change would.
function testsPinning(tree: Record<string, string>, runs: string[][]): RunTests {
  return (testFiles) => {
    runs.push(testFiles);
    return tree[LIMIT_FILE] === LIMIT_ON_MAIN ? "failed" : "passed";
  };
}

function allPass(runs: string[][]): RunTests {
  return (testFiles) => {
    runs.push(testFiles);
    return "passed";
  };
}

function branchTree(): Record<string, string> {
  return {
    [LIMIT_FILE]: LIMIT_ON_BRANCH,
    "src/features/plans/photo-limit/index.ts": 'export { COUNT } from "./queries";\n',
    "test/photo-limit.test.ts": 'import { COUNT } from "../src/features/plans/photo-limit";\n',
    "test/dates.test.ts": 'import { day } from "../src/core/dates";\n',
    "src/core/dates.ts": "export const day = 1;\n",
  };
}

describe("finding the tests that reach a file", () => {
  it("resolves relative imports with and without extensions, and index files", () => {
    const exists = (path: string) => ["src/a.ts", "src/b.tsx", "src/c/index.ts", "src/e.txt"].includes(path);
    const text = 'import { a } from "./a";\nimport B from "./b.tsx";\nexport * from "./c";\nconst d = await import("./a");\nimport e from "./e.txt";\nimport { Hono } from "hono";';
    expect(importsOf("src/x.ts", text, exists).sort()).toEqual(["src/a.ts", "src/b.tsx", "src/c/index.ts", "src/e.txt"]);
  });

  it("counts a test that calls the Worker as importing its entry", () => {
    const text = 'import { exports } from "cloudflare:workers";\nimport { env } from "cloudflare:test";';
    expect(importsOf("test/a.test.ts", text, () => false)).toEqual(["src/index.ts"]);
  });

  it("follows imports through helpers and other source files, and leaves out tests that never reach the file", () => {
    const tree: Record<string, string> = { ...branchTree(), "test/helper.ts": 'import "../src/features/plans/photo-limit/index.ts";\n', "test/other.test.ts": 'import "./helper";\n' };
    expect(testsReaching(LIMIT_FILE, ["test/photo-limit.test.ts", "test/dates.test.ts", "test/other.test.ts"], (path) => tree[path] ?? null)).toEqual([
      "test/photo-limit.test.ts",
      "test/other.test.ts",
    ]);
  });
});

describe("checking that a test pins each changed file", () => {
  it("passes a file whose change a test notices, running only the tests that reach it, and puts the branch's copy back", () => {
    const tree = branchTree();
    const runs: string[][] = [];
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }), fakeFiles(tree), testsPinning(tree, runs));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("1 changed source files checked");
    expect(runs).toEqual([["test/photo-limit.test.ts"]]);
    expect(tree[LIMIT_FILE]).toBe(LIMIT_ON_BRANCH);
  });

  it("names a file whose change no test notices, and says to add a test", () => {
    const tree = branchTree();
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }), fakeFiles(tree), allPass([]));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain(`\`${LIMIT_FILE}\`: with main's copy put back, all 1 test files that import it still pass.`);
    expect(verdict.message).toContain("Add a unit test that fails without the change");
    expect(tree[LIMIT_FILE]).toBe(LIMIT_ON_BRANCH);
  });

  it("names a changed file that no test imports", () => {
    const tree = { ...branchTree(), "src/core/lonely.ts": "export const x = 2;\n" };
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff("src/core/lonely.ts", ["export const x = 2;"]), { "src/core/lonely.ts": "export const x = 1;\n" }), fakeFiles(tree), allPass([]));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("`src/core/lonely.ts`: no test file imports it.");
  });

  it("puts the branch's copy back even when the test run throws", () => {
    const tree = branchTree();
    const runTests: RunTests = () => {
      throw new Error("vitest is missing");
    };
    expect(() => checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }), fakeFiles(tree), runTests)).toThrow("vitest is missing");
    expect(tree[LIMIT_FILE]).toBe(LIMIT_ON_BRANCH);
  });

  it("skips styles, browser wiring, tests, docs and changes to comments or formatting alone, without running tests", () => {
    const tree = { ...branchTree(), "src/core/dates.ts": "export const day =\n  1;\n" };
    const diff = [
      fileDiff("src/pages/styles.ts", ["export const CSS = 'a';"]),
      fileDiff("src/client/dom/toast.ts", ["show();"]),
      fileDiff("test/dates.test.ts", ["expect(1);"]),
      fileDiff("docs/map.md", ["words"]),
      fileDiff("src/core/email.ts", ["// clearer words"]),
      fileDiff("src/core/dates.ts", ["export const day =", "  1;"]),
    ].join("\n");
    const onMain = { "src/pages/styles.ts": "x", "src/client/dom/toast.ts": "x", "src/core/email.ts": "// old words\n", "src/core/dates.ts": "export const day = 1;\n" };
    const runs: string[][] = [];
    const verdict = checkUnpinnedChanges(fakeGit(diff, onMain), fakeFiles(tree), allPass(runs));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("0 changed source files checked");
    expect(runs).toEqual([]);
  });

  it("skips a new file, which has no copy on main", () => {
    const tree = { ...branchTree(), "src/core/new.ts": "export const x = 1;\n" };
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff("src/core/new.ts", ["export const x = 1;"], { isNew: true }), {}), fakeFiles(tree), allPass([]));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("src/core/new.ts is new");
  });

  it("skips a file named by an Unpinned: or Untested: trailer and prints the reason", () => {
    const tree = branchTree();
    const messages = `Rename a helper\n\nUnpinned: ${LIMIT_FILE} — only renames a constant\n`;
    const runs: string[][] = [];
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }, messages), fakeFiles(tree), allPass(runs));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain(`${LIMIT_FILE} skipped: only renames a constant`);
    expect(runs).toEqual([]);

    const untested = checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }, `Untested: ${LIMIT_FILE} - no test can see it\n`), fakeFiles(branchTree()), allPass([]));
    expect(untested.exitCode).toBe(0);
  });

  it("doesn't count a trailer with no reason", () => {
    const verdict = checkUnpinnedChanges(fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), { [LIMIT_FILE]: LIMIT_ON_MAIN }, `Unpinned: ${LIMIT_FILE}\n`), fakeFiles(branchTree()), allPass([]));
    expect(verdict.exitCode).toBe(1);
  });

  it("only warns when origin/main isn't available", () => {
    const git = { ...fakeGit(fileDiff(LIMIT_FILE, [LIMIT_ON_BRANCH]), {}), mergeBase: () => null };
    const verdict = checkUnpinnedChanges(git, fakeFiles(branchTree()), allPass([]));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("skipped");
  });
});

describe("telling code changes from formatting", () => {
  it("treats rewrapped lines and changed comments as the same code, and a changed value as different", () => {
    expect(isSameCode("f(a, b);\n", "f(\n  a,\n  b\n);\n")).toBe(true);
    expect(isSameCode("// old\nx();\n", "// new words\nx();\n")).toBe(true);
    expect(isSameCode("x(1);\n", "x(2);\n")).toBe(false);
  });
});
