// Names the changed lines in src/ that no unit test ran, and browser wiring changed without an e2e spec, compared with main.
// Run by `npm test` after tests-not-removed, reading the coverage that `vitest run --coverage` wrote. Setup problems only warn.

export type Position = { line: number; column: number | null };
export type FileCoverage = {
  statementMap: Record<string, { start: Position; end: Position }>;
  s: Record<string, number>;
};
// Keyed by repo-relative path, like "src/core/email.ts".
export type Coverage = Record<string, FileCoverage>;

export type Git = {
  mergeBase(): string | null;
  commitMessages(base: string): string;
  // `git diff --unified=0` from the base to the working tree, with untracked files as new files.
  diff(base: string): string;
};

export type Verdict = { exitCode: 0 | 1; message: string };

type FileChange = { path: string; addedLines: number[]; isRealChange: boolean };

const TRAILER = /^Untested:[ \t]*(\S+)[ \t]+[—–-]+[ \t]*(\S.*)$/gm;
export const SOURCE_FILE = /^src\/.+\.tsx?$/;
export const OUT_OF_SCOPE = /\.d\.ts$|\.generated\.ts$|(?:^|\/)styles\.ts$/;
const BROWSER_WIRING = /^src\/(?:.+\/)?client\/(?:.+\/)?(?!_)[^/]+$/;
const E2E_SPEC = /^e2e\/.+\.spec\.ts$/;
const COMMENT_OR_BLANK = /^\s*(?:$|\/\/|\/\*|\*)/;

export function isBrowserWiring(path: string): boolean {
  return SOURCE_FILE.test(path) && BROWSER_WIRING.test(path);
}

export function parseDiff(diff: string): FileChange[] {
  const changes: FileChange[] = [];
  let current: FileChange | null = null;
  let nextLine = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = null;
      continue;
    }
    if (line.startsWith("+++ ")) {
      const path = line.slice(4).replace(/^b\//, "");
      current = { path, addedLines: [], isRealChange: false };
      if (path !== "/dev/null") changes.push(current);
      continue;
    }
    if (line.startsWith("--- ")) continue;
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      nextLine = Number(hunk[1]);
      continue;
    }
    if (!current) continue;
    const isAdded = line.startsWith("+");
    const isRemoved = line.startsWith("-");
    if (!isAdded && !isRemoved) continue;
    if (!COMMENT_OR_BLANK.test(line.slice(1))) current.isRealChange = true;
    if (isAdded) current.addedLines.push(nextLine++);
  }
  return changes;
}

// A line counts as run when the innermost statement covering it ran. Lines with no statement (types, braces, comments) don't count either way.
export function unrunLines(coverage: FileCoverage, lines: number[]): number[] {
  const statements = Object.entries(coverage.statementMap).map(([id, range]) => ({ ...range, count: coverage.s[id] ?? 0 }));
  return lines.filter((line) => {
    const covering = statements.filter((statement) => statement.start.line <= line && line <= statement.end.line);
    if (covering.length === 0) return false;
    const span = (statement: { start: Position; end: Position }) => statement.end.line - statement.start.line;
    const isInside = (statement: (typeof covering)[number], best: (typeof covering)[number]) =>
      span(statement) < span(best) || (span(statement) === span(best) && statement.start.line > best.start.line);
    const innermost = covering.reduce((best, statement) => (isInside(statement, best) ? statement : best));
    return innermost.count === 0;
  });
}

export function describeLines(lines: number[]): string {
  const ranges: string[] = [];
  let start = lines[0];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const next = lines[i + 1];
    if (next === line + 1) continue;
    ranges.push(start === line ? `${line}` : `${start}-${line}`);
    start = next;
  }
  return ranges.join(",");
}

function allowances(messages: string): Map<string, string> {
  const allowed = new Map<string, string>();
  for (const match of messages.matchAll(TRAILER)) allowed.set(match[1]!, match[2]!.trim());
  return allowed;
}

export function checkUntestedChanges(git: Git, coverage: Coverage | null): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "untested-changes: skipped, origin/main isn't available." };

  const changes = parseDiff(git.diff(base));
  const allowed = allowances(git.commitMessages(base));
  const sources = changes.filter((change) => SOURCE_FILE.test(change.path) && !OUT_OF_SCOPE.test(change.path) && change.isRealChange);
  const changesSpec = changes.some((change) => E2E_SPEC.test(change.path) && change.isRealChange);

  const problems: string[] = [];
  const notes: string[] = [];
  for (const change of sources) {
    const reason = allowed.get(change.path);
    if (reason) {
      notes.push(`  ${change.path} skipped: ${reason}`);
      continue;
    }
    if (isBrowserWiring(change.path)) {
      if (!changesSpec) problems.push(`  \`${change.path}\` runs only in a browser, and this branch adds or changes no e2e spec.`);
      continue;
    }
    if (!coverage) continue;
    const fileCoverage = coverage[change.path];
    if (!fileCoverage) {
      notes.push(`  ${change.path} isn't in the coverage report, so it wasn't checked.`);
      continue;
    }
    const unrun = unrunLines(fileCoverage, change.addedLines);
    if (unrun.length > 0) problems.push(`  \`${change.path}:${describeLines(unrun)}\` is not run by any test.`);
  }

  const warning = coverage ? [] : ["untested-changes: warning, no coverage report, so only browser wiring was checked."];
  const noted = notes.length > 0 ? ["Not checked:", ...notes] : [];
  if (problems.length === 0) {
    return { exitCode: 0, message: [...warning, `untested-changes: ok, ${sources.length} changed source files checked.`, ...noted].join("\n") };
  }
  return {
    exitCode: 1,
    message: [
      ...warning,
      "untested-changes: some changes have no test.",
      ...problems,
      ...noted,
      "Add a unit test that runs those lines. A file under client/ without a leading _ runs only in a page, so change or add an e2e spec that fails on main.",
      "If a change really needs no test, add a commit with a trailer line `Untested: <path> — <why>`.",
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

  const untrackedAsDiff = () =>
    lines(git(["ls-files", "--others", "--exclude-standard", "--", "src", "e2e"]))
      .map((path) => {
        const body = fs.readFileSync(`${repo}/${path}`, "utf8").replace(/\n$/, "").split("\n");
        return [`diff --git a/${path} b/${path}`, "--- /dev/null", `+++ b/${path}`, `@@ -0,0 +1,${body.length} @@`, ...body.map((line) => `+${line}`)].join("\n");
      })
      .join("\n");

  // `--base <ref>` checks against that commit instead of the merge base with origin/main.
  const baseFlag = process.argv.indexOf("--base");
  const against = baseFlag === -1 ? "origin/main" : (process.argv[baseFlag + 1] ?? "origin/main");

  const tools: Git = {
    mergeBase() {
      try {
        return git(["merge-base", against, "HEAD"]).trim() || null;
      } catch {
        return null;
      }
    },
    commitMessages: (base) => git(["log", "--format=%B", `${base}..HEAD`]),
    diff: (base) => `${git(["diff", "--unified=0", "--no-color", "--no-ext-diff", "-M", "--ignore-all-space", base, "--", "src", "e2e"])}\n${untrackedAsDiff()}`,
  };

  const readCoverage = (): Coverage | null => {
    const file = `${repo}/coverage/coverage-final.json`;
    if (!fs.existsSync(file)) return null;
    const report: Record<string, FileCoverage & { path: string }> = JSON.parse(fs.readFileSync(file, "utf8"));
    return Object.fromEntries(Object.values(report).map((entry) => [entry.path.replace(`${repo}/`, ""), entry]));
  };

  let verdict: Verdict;
  try {
    let coverage: Coverage | null = null;
    try {
      coverage = readCoverage();
    } catch {
      coverage = null;
    }
    verdict = checkUntestedChanges(tools, coverage);
  } catch (err) {
    verdict = { exitCode: 0, message: `untested-changes: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("untested-changes.ts")) await main();
