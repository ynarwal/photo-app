import { describe, expect, it } from "vitest";
import { checkUntestedChanges, describeLines, isBrowserWiring, parseDiff, unrunLines, type Coverage, type FileCoverage, type Git } from "../scripts/untested-changes";

const BASE = "abc123";

function fakeGit(diff: string, options: { messages?: string; base?: string | null } = {}): Git {
  return {
    mergeBase: () => (options.base === undefined ? BASE : options.base),
    commitMessages: () => options.messages ?? "Add a thing\n",
    diff: () => diff,
  };
}

function fileDiff(path: string, start: number, added: string[], removed: string[] = []): string {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -${start},${removed.length} +${start},${added.length} @@`,
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
  ].join("\n");
}

// One statement per [start, end, count].
function fileCoverage(statements: [number, number, number][]): FileCoverage {
  const statementMap: FileCoverage["statementMap"] = {};
  const s: FileCoverage["s"] = {};
  statements.forEach(([start, end, count], i) => {
    statementMap[i] = { start: { line: start, column: 0 }, end: { line: end, column: 1 } };
    s[i] = count;
  });
  return { statementMap, s };
}

const EMAIL_LINES = ["  const width = 130;", "  return width;"];

describe("reading the diff", () => {
  it("lists each file's added line numbers", () => {
    const diff = `${fileDiff("src/a.ts", 10, ["x();", "y();"], ["old();"])}\n${fileDiff("src/b.ts", 3, ["z();"])}`;
    expect(parseDiff(diff)).toEqual([
      { path: "src/a.ts", addedLines: [10, 11], isRealChange: true },
      { path: "src/b.ts", addedLines: [3], isRealChange: true },
    ]);
  });

  it("doesn't count a change to comments and blank lines alone as a real change", () => {
    const [change] = parseDiff(fileDiff("src/a.ts", 4, ["// clearer words", "", "/* more */"], ["// old words"]));
    expect(change?.isRealChange).toBe(false);
  });

  it("ignores deleted files", () => {
    const diff = ["diff --git a/src/a.ts b/src/a.ts", "--- a/src/a.ts", "+++ /dev/null", "@@ -1,1 +0,0 @@", "-x();"].join("\n");
    expect(parseDiff(diff)).toEqual([]);
  });
});

describe("finding unrun lines", () => {
  it("names a line whose innermost statement never ran, even inside an outer statement that did", () => {
    const coverage = fileCoverage([
      [1, 10, 1],
      [4, 5, 0],
      [7, 7, 3],
    ]);
    expect(unrunLines(coverage, [4, 5, 7, 12])).toEqual([4, 5]);
  });

  it("joins neighbouring lines into ranges", () => {
    expect(describeLines([41, 42, 43, 45, 50, 51])).toBe("41-43,45,50-51");
  });

  it("knows which files run only in a browser", () => {
    expect(isBrowserWiring("src/features/event-page/client/dom/send-photo.ts")).toBe(true);
    expect(isBrowserWiring("src/features/event-page/client/upload.ts")).toBe(true);
    expect(isBrowserWiring("src/client/dom/toast.ts")).toBe(true);
    expect(isBrowserWiring("src/features/event-page/client/_send-photo.ts")).toBe(false);
    expect(isBrowserWiring("src/client/_dates.ts")).toBe(false);
    expect(isBrowserWiring("src/core/email.ts")).toBe(false);
  });
});

describe("checking that changed source has a test", () => {
  it("names an uncovered changed line as file and line", () => {
    const coverage: Coverage = { "src/core/email.ts": fileCoverage([[41, 41, 0], [42, 42, 0]]) };
    const verdict = checkUntestedChanges(fakeGit(fileDiff("src/core/email.ts", 41, EMAIL_LINES)), coverage);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("`src/core/email.ts:41-42` is not run by any test.");
    expect(verdict.message).toContain("Untested:");
  });

  it("passes a changed line that a test ran", () => {
    const coverage: Coverage = { "src/core/email.ts": fileCoverage([[41, 41, 2], [42, 42, 2]]) };
    const verdict = checkUntestedChanges(fakeGit(fileDiff("src/core/email.ts", 41, EMAIL_LINES)), coverage);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("ok");
  });

  it("requires an e2e spec when browser wiring changes", () => {
    const diff = fileDiff("src/features/event-page/client/dom/send-photo.ts", 41, ["  form.append('latitude', lat);"]);
    const verdict = checkUntestedChanges(fakeGit(diff), {});
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("`src/features/event-page/client/dom/send-photo.ts` runs only in a browser");
  });

  it("passes browser wiring changed alongside an e2e spec", () => {
    const diff = `${fileDiff("src/features/event-page/client/upload.ts", 53, ["  send();"])}\n${fileDiff("e2e/upload.spec.ts", 9, ["  await expect(page.locator('x')).toBeVisible();"])}`;
    expect(checkUntestedChanges(fakeGit(diff), {}).exitCode).toBe(0);
  });

  it("doesn't count a comment-only change to browser wiring", () => {
    const diff = fileDiff("src/features/event-page/client/upload.ts", 53, ["  // a clearer note"], ["  // a note"]);
    expect(checkUntestedChanges(fakeGit(diff), {}).exitCode).toBe(0);
  });

  it("skips a file named by an Untested: trailer and prints the reason", () => {
    const diff = `${fileDiff("src/core/email.ts", 41, EMAIL_LINES)}\n${fileDiff("src/client/dom/toast.ts", 3, ["show();"])}`;
    const coverage: Coverage = { "src/core/email.ts": fileCoverage([[41, 42, 0]]) };
    const messages = "Tidy logs\n\nUntested: src/core/email.ts — log wording only\nUntested: src/client/dom/toast.ts - timing only\n";
    const verdict = checkUntestedChanges(fakeGit(diff, { messages }), coverage);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("log wording only");
    expect(verdict.message).toContain("timing only");
  });

  it("doesn't count a trailer with no reason", () => {
    const coverage: Coverage = { "src/core/email.ts": fileCoverage([[41, 42, 0]]) };
    const verdict = checkUntestedChanges(fakeGit(fileDiff("src/core/email.ts", 41, EMAIL_LINES), { messages: "Untested: src/core/email.ts\n" }), coverage);
    expect(verdict.exitCode).toBe(1);
  });

  it("leaves tests, docs, workflows and styles.ts files alone", () => {
    const diff = [
      fileDiff("test/a.test.ts", 1, ["x();"]),
      fileDiff("docs/map.md", 1, ["words"]),
      fileDiff(".github/workflows/ci.yml", 1, ["run: x"]),
      fileDiff("src/features/event-page/styles.ts", 1, [".a { color: red; }"]),
    ].join("\n");
    const verdict = checkUntestedChanges(fakeGit(diff), {});
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("0 changed source files checked");
  });

  it("only warns when origin/main isn't available", () => {
    const verdict = checkUntestedChanges(fakeGit(fileDiff("src/client/dom/toast.ts", 3, ["show();"]), { base: null }), {});
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("origin/main isn't available");
  });

  it("only warns about server code when there is no coverage report, but still checks browser wiring", () => {
    const withServer = checkUntestedChanges(fakeGit(fileDiff("src/core/email.ts", 41, EMAIL_LINES)), null);
    expect(withServer.exitCode).toBe(0);
    expect(withServer.message).toContain("no coverage report");
    const withWiring = checkUntestedChanges(fakeGit(fileDiff("src/client/dom/toast.ts", 3, ["show();"])), null);
    expect(withWiring.exitCode).toBe(1);
  });
});
