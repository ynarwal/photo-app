// Checks that a branch doesn't remove test cases or assertions, or skip tests, compared with main.
// Run by `npm test` after new-tests-fail-on-main. Setup problems only warn: a bug here must not turn every pull request red.

export type Files = Record<string, string>;

export type Git = {
  mergeBase(): string | null;
  commitMessages(base: string): string;
  filesAt(base: string): Files;
  workingTreeFiles(): Files;
};

export type Counts = { tests: number; expects: number; skips: number };
export type Verdict = { exitCode: 0 | 1; message: string };

const TRAILER = /^Tests-removed:[ \t]*(\S.*)$/m;
const TEST_FILE = /^(?:test\/.+\.test\.tsx?|e2e\/.+\.spec\.ts)$/;
const TEST_CASE = /(?<![\w.$])(?:it|test)(?:\.each(?:`[^`]*`)?)?\s*\(/g;
const EXPECT = /(?<![\w.$])expect\s*\(/g;
const SKIP = /\.(?:skip|only|todo|fixme)\s*\(/g;

export function isTestFile(path: string): boolean {
  return TEST_FILE.test(path);
}

export function countSource(source: string): Counts {
  return {
    tests: source.match(TEST_CASE)?.length ?? 0,
    expects: source.match(EXPECT)?.length ?? 0,
    skips: source.match(SKIP)?.length ?? 0,
  };
}

function countFiles(files: Files): Map<string, Counts> {
  const counts = new Map<string, Counts>();
  for (const [path, source] of Object.entries(files)) {
    if (isTestFile(path)) counts.set(path, countSource(source));
  }
  return counts;
}

function total(counts: Map<string, Counts>): Counts {
  const sum = { tests: 0, expects: 0, skips: 0 };
  for (const count of counts.values()) {
    sum.tests += count.tests;
    sum.expects += count.expects;
    sum.skips += count.skips;
  }
  return sum;
}

function describeCounts(count: Counts): string {
  return `${count.tests} tests, ${count.expects} expects, ${count.skips} skips`;
}

function changedFiles(before: Map<string, Counts>, after: Map<string, Counts>): string[] {
  const none = { tests: 0, expects: 0, skips: 0 };
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  const lines: string[] = [];
  for (const path of paths) {
    const was = before.get(path) ?? none;
    const now = after.get(path) ?? none;
    const isSame = was.tests === now.tests && was.expects === now.expects && was.skips === now.skips;
    if (!isSame) lines.push(`  ${path}: ${describeCounts(was)} -> ${describeCounts(now)}`);
  }
  return lines;
}

export function checkTestsNotRemoved(git: Git): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "tests-not-removed: skipped, origin/main isn't available." };

  const before = countFiles(git.filesAt(base));
  const after = countFiles(git.workingTreeFiles());
  const was = total(before);
  const now = total(after);
  const summary = `main has ${describeCounts(was)}; this branch has ${describeCounts(now)}`;

  const losesTests = now.tests < was.tests;
  const losesExpects = now.expects < was.expects;
  const addsSkips = now.skips > was.skips;
  if (!losesTests && !losesExpects && !addsSkips) return { exitCode: 0, message: `tests-not-removed: ok, ${summary}.` };

  const trailer = git.commitMessages(base).match(TRAILER);
  if (trailer) return { exitCode: 0, message: `tests-not-removed: ok, ${summary}. Removal explained by a commit: Tests-removed: ${trailer[1]!.trim()}` };

  return {
    exitCode: 1,
    message: [
      `tests-not-removed: ${summary}.`,
      "A branch must not remove test cases or expect( calls, or add .skip(, .only(, .todo( or .fixme(.",
      "Files whose counts changed:",
      ...changedFiles(before, after),
      "If tests really had to go, for example because a feature was taken out, add a commit with a trailer line `Tests-removed: <why>`.",
    ].join("\n"),
  };
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number };

async function main(): Promise<void> {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const repo = process.cwd();

  const git = (args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  const lines = (text: string) => text.split("\n").filter(Boolean);
  const isFile = (path: string) => fs.existsSync(`${repo}/${path}`) && fs.statSync(`${repo}/${path}`).isFile();

  const tools: Git = {
    mergeBase() {
      try {
        return git(["merge-base", "origin/main", "HEAD"]).trim() || null;
      } catch {
        return null;
      }
    },
    commitMessages: (base) => git(["log", "--format=%B", `${base}..HEAD`]),
    filesAt(base) {
      const paths = lines(git(["ls-tree", "-r", "--name-only", base, "--", "test", "e2e"])).filter(isTestFile);
      return Object.fromEntries(paths.map((path) => [path, git(["show", `${base}:${path}`])]));
    },
    workingTreeFiles() {
      const paths = lines(git(["ls-files", "--cached", "--others", "--exclude-standard", "--", "test", "e2e"]));
      const existing = [...new Set(paths)].filter((path) => isTestFile(path) && isFile(path));
      return Object.fromEntries(existing.map((path) => [path, fs.readFileSync(`${repo}/${path}`, "utf8")]));
    },
  };

  let verdict: Verdict;
  try {
    verdict = checkTestsNotRemoved(tools);
  } catch (err) {
    verdict = { exitCode: 0, message: `tests-not-removed: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("tests-not-removed.ts")) await main();
