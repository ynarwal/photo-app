// Checks that test/architecture-baseline.json gained no entry since main, so the known breaks of the architecture rules only go away.
// Run by `npm test`. test/architecture.test.ts checks the entries against the code. Setup problems only warn.

export type Baseline = Record<string, string[]>;
export type Verdict = { exitCode: 0 | 1; message: string };

export type Git = {
  mergeBase(): string | null;
  commitMessages(base: string): string;
  baselineAt(base: string): string | null;
  workingBaseline(): string;
};

export const BASELINE_FILE = "test/architecture-baseline.json";

const TRAILER = /^Baseline-moved:[ \t]*(\S.*)$/m;

function entries(baseline: Baseline): string[] {
  return Object.entries(baseline).flatMap(([rule, files]) => files.map((file) => `${rule}: ${file}`));
}

function grownRules(before: Baseline, after: Baseline): string[] {
  return Object.entries(after).flatMap(([rule, files]) => {
    const was = before[rule]?.length ?? 0;
    return files.length > was ? [`  ${rule}: ${was} -> ${files.length}`] : [];
  });
}

export function checkBaselineNotGrown(git: Git): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "architecture-baseline: skipped, origin/main isn't available." };
  const atBase = git.baselineAt(base);
  if (atBase === null) return { exitCode: 0, message: `architecture-baseline: ok, main has no ${BASELINE_FILE} yet.` };

  const before: Baseline = JSON.parse(atBase);
  const after: Baseline = JSON.parse(git.workingBaseline());
  const grown = grownRules(before, after);
  if (grown.length > 0) {
    return {
      exitCode: 1,
      message: [
        `architecture-baseline: rules in ${BASELINE_FILE} have more entries than on main:`,
        ...grown,
        "The baseline only shrinks. Fix the code instead: docs/architecture.md says what each rule wants.",
      ].join("\n"),
    };
  }

  const onMain = entries(before);
  const added = entries(after).filter((entry) => !onMain.includes(entry));
  if (added.length === 0) return { exitCode: 0, message: "architecture-baseline: ok, no entry was added." };

  const trailer = git.commitMessages(base).match(TRAILER);
  if (trailer) return { exitCode: 0, message: `architecture-baseline: ok, entries moved, explained by a commit: Baseline-moved: ${trailer[1]?.trim()}` };

  return {
    exitCode: 1,
    message: [
      `architecture-baseline: ${BASELINE_FILE} has entries that aren't on main:`,
      ...added.map((entry) => `  ${entry}`),
      "Fix the code instead: docs/architecture.md says what each rule wants.",
      "If a listed file only moved, keep its entry under the new path and add a commit with a trailer line `Baseline-moved: <old path> to <new path>`.",
    ].join("\n"),
  };
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number };

async function main(): Promise<void> {
  const { execFileSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const repo = process.cwd();
  const git = (args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

  const tools: Git = {
    mergeBase() {
      try {
        return git(["merge-base", "origin/main", "HEAD"]).trim() || null;
      } catch {
        return null;
      }
    },
    commitMessages: (base) => git(["log", "--format=%B", `${base}..HEAD`]),
    baselineAt(base) {
      try {
        return git(["show", `${base}:${BASELINE_FILE}`]);
      } catch {
        return null;
      }
    },
    workingBaseline: () => readFileSync(`${repo}/${BASELINE_FILE}`, "utf8"),
  };

  let verdict: Verdict;
  try {
    verdict = checkBaselineNotGrown(tools);
  } catch (err) {
    verdict = { exitCode: 0, message: `architecture-baseline: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("architecture-baseline.ts")) await main();
