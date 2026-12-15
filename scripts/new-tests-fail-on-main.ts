// Checks that a branch's new or changed tests fail on main, so they prove the change they come with.
// Run by `npm test` after vitest, and with --e2e by CI's e2e job. Setup problems only warn: a bug here must not turn every pull request red.

export type Git = {
  mergeBase(): string | null;
  changedFiles(base: string): string[];
  commitMessages(base: string): string;
  readFile(path: string): string | null;
};

export type MainRun = { kind: "passed" } | { kind: "failed" } | { kind: "broken"; reason: string };
export type RunOnMain = (base: string, testFiles: string[], helperFiles: string[]) => Promise<MainRun>;
export type Verdict = { exitCode: 0 | 1; message: string };
type Suite = { name: string; dir: string; file: RegExp; noun: string };

const UNIT_TESTS: Suite = { name: "new-tests-fail-on-main", dir: "test/", file: /^test\/.+\.test\.tsx?$/, noun: "test" };
export const E2E_SPECS: Suite = { name: "new-tests-fail-on-main --e2e", dir: "e2e/", file: /^e2e\/.+\.spec\.ts$/, noun: "e2e spec" };

const TRAILER = /^No-behaviour-change:\s*\S/m;
const IMPORT_SPECIFIER = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g;
const IMPORT_EXTENSIONS = ["", ".ts", ".tsx", "/index.ts"];
const PLAYWRIGHT_TIMEOUT_MS = 10 * 60_000;

function skip(suite: Suite, reason: string): Verdict {
  return { exitCode: 0, message: `${suite.name}: skipped, ${reason}.` };
}

function joinPath(dir: string, relative: string): string {
  const parts = dir.split("/");
  for (const part of relative.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function dirOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/"));
}

export function testHelpers(testFiles: string[], readFile: Git["readFile"], dir = UNIT_TESTS.dir): string[] {
  const seen = new Set(testFiles);
  const helpers: string[] = [];
  const queue = [...testFiles];
  while (queue.length) {
    const file = queue.shift()!;
    const source = readFile(file) ?? "";
    for (const match of source.matchAll(IMPORT_SPECIFIER)) {
      const target = joinPath(dirOf(file), match[1]!);
      if (!target.startsWith(dir)) continue;
      const found = IMPORT_EXTENSIONS.map((ext) => target + ext).find((path) => readFile(path) !== null);
      if (!found || seen.has(found)) continue;
      seen.add(found);
      helpers.push(found);
      queue.push(found);
    }
  }
  return helpers;
}

export async function checkNewTests(git: Git, runOnMain: RunOnMain, suite = UNIT_TESTS): Promise<Verdict> {
  const base = git.mergeBase();
  if (!base) return skip(suite, "origin/main isn't available");

  const changed = git.changedFiles(base);
  const changesTests = changed.some((file) => file.startsWith(suite.dir));
  if (!changesTests) return skip(suite, `no file under ${suite.dir} was added or changed`);
  const changesCode = changed.some((file) => file.startsWith("src/") || file.startsWith("migrations/"));
  if (!changesCode) return skip(suite, "no file under src/ or migrations/ changed, so this is a test-only change");
  if (TRAILER.test(git.commitMessages(base))) return skip(suite, "a commit has a No-behaviour-change: trailer");

  const testFiles = changed.filter((file) => suite.file.test(file) && git.readFile(file) !== null);
  if (!testFiles.length) return skip(suite, `no ${suite.noun} file was added or changed, only helpers`);

  const run = await runOnMain(base, testFiles, testHelpers(testFiles, git.readFile, suite.dir));
  const names = testFiles.join(", ");
  if (run.kind === "broken") return { exitCode: 0, message: `${suite.name}: warning, couldn't run the ${suite.noun}s on main (${run.reason}).` };
  if (run.kind === "failed") return { exitCode: 0, message: `${suite.name}: ok, the new or changed ${suite.noun}s fail on main: ${names}.` };
  return {
    exitCode: 1,
    message: [
      `${suite.name}: these new or changed ${suite.noun}s all pass on main too: ${names}.`,
      `A new or changed ${suite.noun} must fail without the change it comes with.`,
      "If the change really doesn't change behaviour, add a commit with a trailer line `No-behaviour-change: <why>`.",
    ].join("\n"),
  };
}

type VitestFile = { name?: string; status?: string };
type VitestReport = { numTotalTests?: number; testResults?: VitestFile[] };

export function readVitestReport(json: string | null, expectedFiles: number): MainRun {
  if (json === null) return { kind: "broken", reason: "vitest wrote no report" };
  let report: VitestReport;
  try {
    report = JSON.parse(json) as VitestReport;
  } catch {
    return { kind: "broken", reason: "vitest's report isn't JSON" };
  }
  const files = report.testResults ?? [];
  const ranEveryFile = files.length === expectedFiles && (report.numTotalTests ?? 0) > 0;
  if (!ranEveryFile) return { kind: "broken", reason: `vitest ran ${files.length} of ${expectedFiles} files` };
  const allPassed = files.every((file) => file.status === "passed");
  return allPassed ? { kind: "passed" } : { kind: "failed" };
}

type PlaywrightStats = { expected?: number; unexpected?: number; flaky?: number };
type PlaywrightReport = { suites?: unknown[]; errors?: { message?: string }[]; stats?: PlaywrightStats };

export function readPlaywrightReport(json: string | null, expectedFiles: number): MainRun {
  if (json === null) return { kind: "broken", reason: "Playwright wrote no report" };
  let report: PlaywrightReport;
  try {
    report = JSON.parse(json) as PlaywrightReport;
  } catch {
    return { kind: "broken", reason: "Playwright's report isn't JSON" };
  }
  const firstError = report.errors?.[0];
  if (firstError) return { kind: "broken", reason: (firstError.message ?? "Playwright reported an error").split("\n")[0]! };

  const stats = report.stats ?? {};
  const failedTests = (stats.unexpected ?? 0) + (stats.flaky ?? 0);
  const ranTests = (stats.expected ?? 0) + failedTests;
  const files = report.suites?.length ?? 0;
  const ranEveryFile = files === expectedFiles && ranTests > 0;
  if (!ranEveryFile) return { kind: "broken", reason: `Playwright ran ${files} of ${expectedFiles} specs` };
  return failedTests === 0 ? { kind: "passed" } : { kind: "failed" };
}

declare const process: { argv: string[]; cwd(): string; env: Record<string, string | undefined>; exitCode?: number };

async function main(): Promise<void> {
  const { execFileSync, spawnSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const repo = process.cwd();
  const isE2e = process.argv.includes("--e2e");
  const suite = isE2e ? E2E_SPECS : UNIT_TESTS;

  const git = (args: string[], cwd = repo) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const lines = (text: string) => text.split("\n").filter(Boolean);
  const readIfExists = (path: string) => (fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null);

  const tools: Git = {
    mergeBase() {
      try {
        return git(["merge-base", "origin/main", "HEAD"]).trim() || null;
      } catch {
        return null;
      }
    },
    changedFiles: (base) => [...new Set([...lines(git(["diff", "--name-only", base])), ...lines(git(["ls-files", "--others", "--exclude-standard"]))])],
    commitMessages: (base) => git(["log", "--format=%B", `${base}..HEAD`]),
    readFile: (path) => (fs.existsSync(`${repo}/${path}`) && fs.statSync(`${repo}/${path}`).isFile() ? fs.readFileSync(`${repo}/${path}`, "utf8") : null),
  };

  const runVitest = (worktree: string, reportFile: string, testFiles: string[]): MainRun => {
    spawnSync(`${worktree}/node_modules/.bin/vitest`, ["run", "--reporter=json", `--outputFile=${reportFile}`, ...testFiles], {
      cwd: worktree,
      stdio: "ignore",
    });
    return readVitestReport(readIfExists(reportFile), testFiles.length);
  };

  const runPlaywright = (worktree: string, reportFile: string, specs: string[]): MainRun => {
    const result = spawnSync(`${worktree}/node_modules/.bin/playwright`, ["test", ...specs, "--retries=0", "--workers=1", "--reporter=json"], {
      cwd: worktree,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile },
      stdio: ["ignore", "ignore", "inherit"],
      timeout: PLAYWRIGHT_TIMEOUT_MS,
    });
    if (result.error) return { kind: "broken", reason: result.error.message };
    return readPlaywrightReport(readIfExists(reportFile), specs.length);
  };

  const runSuite = isE2e ? runPlaywright : runVitest;
  const runOnMain: RunOnMain = async (base, testFiles, helperFiles) => {
    const tmp = fs.mkdtempSync(`${os.tmpdir()}/new-tests-fail-on-main-`);
    const worktree = `${tmp}/main`;
    try {
      git(["worktree", "add", "--detach", worktree, base]);
      if (!fs.existsSync(`${worktree}/migrations`)) return { kind: "broken", reason: "main has no migrations folder" };
      for (const file of [...testFiles, ...helperFiles]) {
        fs.mkdirSync(`${worktree}/${dirOf(file)}`, { recursive: true });
        fs.copyFileSync(`${repo}/${file}`, `${worktree}/${file}`);
      }
      fs.symlinkSync(`${repo}/node_modules`, `${worktree}/node_modules`, "dir");
      return runSuite(worktree, `${tmp}/report.json`, testFiles);
    } catch (err) {
      return { kind: "broken", reason: err instanceof Error ? err.message.split("\n")[0]! : String(err) };
    } finally {
      try {
        git(["worktree", "remove", "--force", worktree]);
      } catch {
        git(["worktree", "prune"]);
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  };

  let verdict: Verdict;
  try {
    verdict = await checkNewTests(tools, runOnMain, suite);
  } catch (err) {
    verdict = { exitCode: 0, message: `${suite.name}: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("new-tests-fail-on-main.ts")) await main();
