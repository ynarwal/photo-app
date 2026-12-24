// Names the changed files in src/ whose change no unit test notices: with main's copy of that one file put back, every test that reaches it still passes.
// Run by `npm test` after untested-changes. Runs only the test files that import the file, directly or through other files. Setup problems only warn.
import { isBrowserWiring, OUT_OF_SCOPE, parseDiff, SOURCE_FILE } from "./untested-changes.ts";

export type Git = {
  mergeBase(): string | null;
  commitMessages(base: string): string;
  // `git diff --unified=0` from the base to the working tree, with untracked files as new files.
  diff(base: string): string;
  // The file's text at the base, or null when it didn't exist there.
  fileAt(base: string, path: string): string | null;
};

export type Files = {
  // The file's text in the working tree, or null when there is none.
  read(path: string): string | null;
  write(path: string, text: string): void;
  // Every file under test/, test files and their helpers alike.
  testDirectory(): string[];
};

// Runs these test files and says whether every test passed.
export type RunTests = (testFiles: string[]) => "passed" | "failed";

export type Verdict = { exitCode: 0 | 1; message: string };

const TRAILER = /^(?:Unpinned|Untested):[ \t]*(\S+)[ \t]+[—–-]+[ \t]*(\S.*)$/gm;
const TEST_FILE = /^test\/.+\.test\.tsx?$/;
const WORKER_ENTRY = "src/index.ts";
const IMPORT_SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"'\n]+)["']/g;
// Tests reach the whole Worker through `exports.default.fetch(...)`.
const IMPORTS_WORKER = /\bimport\s*\{[^}]*\bexports\b[^}]*\}\s*from\s*["']cloudflare:workers["']/;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

function allowances(messages: string): Map<string, string> {
  const allowed = new Map<string, string>();
  for (const match of messages.matchAll(TRAILER)) allowed.set(match[1]!, match[2]!.trim());
  return allowed;
}

// Two copies that differ only in whitespace, line breaks and comment lines are the same code.
export function isSameCode(a: string, b: string): boolean {
  const code = (text: string) =>
    text
      .split("\n")
      .filter((line) => !COMMENT_LINE.test(line))
      .join("")
      .replace(/\s+/g, "");
  return code(a) === code(b);
}

function directoryOf(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

function joinPath(directory: string, relative: string): string {
  const parts = directory ? directory.split("/") : [];
  for (const part of relative.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

export function importsOf(path: string, text: string, exists: (path: string) => boolean): string[] {
  const found = new Set<string>();
  if (IMPORTS_WORKER.test(text)) found.add(WORKER_ENTRY);
  for (const match of text.matchAll(IMPORT_SPECIFIER)) {
    const specifier = match[1]!;
    if (!specifier.startsWith(".")) continue;
    const bare = joinPath(directoryOf(path), specifier);
    const candidates = [bare, `${bare}.ts`, `${bare}.tsx`, `${bare}/index.ts`, `${bare}/index.tsx`];
    const resolved = candidates.find(exists);
    if (resolved) found.add(resolved);
  }
  return [...found];
}

// The test files that import the target, directly or through any chain of files.
export function testsReaching(target: string, testFiles: string[], read: (path: string) => string | null): string[] {
  const edges = new Map<string, string[]>();
  const exists = (path: string) => read(path) !== null;
  const importsFrom = (path: string) => {
    const known = edges.get(path);
    if (known) return known;
    const text = read(path) ?? "";
    const found = /\.tsx?$/.test(path) ? importsOf(path, text, exists) : [];
    edges.set(path, found);
    return found;
  };
  return testFiles.filter((testFile) => {
    const seen = new Set([testFile]);
    const queue = [testFile];
    while (queue.length > 0) {
      const next = queue.pop()!;
      if (next === target) return true;
      for (const imported of importsFrom(next)) {
        if (seen.has(imported)) continue;
        seen.add(imported);
        queue.push(imported);
      }
    }
    return false;
  });
}

export function checkUnpinnedChanges(git: Git, files: Files, runTests: RunTests): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "unpinned-changes: skipped, origin/main isn't available." };

  const allowed = allowances(git.commitMessages(base));
  const candidates = parseDiff(git.diff(base)).filter((change) => {
    const isSource = SOURCE_FILE.test(change.path) && !OUT_OF_SCOPE.test(change.path);
    return isSource && change.isRealChange && !isBrowserWiring(change.path);
  });

  const testDirectory = files.testDirectory();
  const testFiles = testDirectory.filter((path) => TEST_FILE.test(path));
  const problems: string[] = [];
  const notes: string[] = [];
  let checked = 0;
  for (const { path } of candidates) {
    const reason = allowed.get(path);
    if (reason) {
      notes.push(`  ${path} skipped: ${reason}`);
      continue;
    }
    const branchCopy = files.read(path);
    const mainCopy = git.fileAt(base, path);
    if (branchCopy === null) continue;
    if (mainCopy === null) {
      notes.push(`  ${path} is new, so there is no copy on main to put back.`);
      continue;
    }
    if (isSameCode(mainCopy, branchCopy)) continue;

    checked++;
    const reaching = testsReaching(path, testFiles, files.read);
    if (reaching.length === 0) {
      problems.push(`  \`${path}\`: no test file imports it.`);
      continue;
    }
    files.write(path, mainCopy);
    let result: "passed" | "failed";
    try {
      result = runTests(reaching);
    } finally {
      files.write(path, branchCopy);
    }
    if (result === "passed") problems.push(`  \`${path}\`: with main's copy put back, all ${reaching.length} test files that import it still pass.`);
  }

  const noted = notes.length > 0 ? ["Not checked:", ...notes] : [];
  if (problems.length === 0) {
    return { exitCode: 0, message: [`unpinned-changes: ok, ${checked} changed source files checked.`, ...noted].join("\n") };
  }
  return {
    exitCode: 1,
    message: [
      "unpinned-changes: no test would notice some changes.",
      ...problems,
      ...noted,
      "Add a unit test that fails without the change to each file named.",
      "If a change really needs no test, such as a pure refactor, add a commit with a trailer line `Unpinned: <path> — <why>`.",
    ].join("\n"),
  };
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number; once(event: string, listener: () => void): void; exit(code: number): never };

async function main(): Promise<void> {
  const { execFileSync, spawnSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const repo = process.cwd();
  const started = Date.now();

  const git = (args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  const lines = (text: string) => text.split("\n").filter(Boolean);

  const untrackedAsDiff = () =>
    lines(git(["ls-files", "--others", "--exclude-standard", "--", "src"]))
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
    diff: (base) => `${git(["diff", "--unified=0", "--no-color", "--no-ext-diff", "-M", "--ignore-all-space", base, "--", "src"])}\n${untrackedAsDiff()}`,
    fileAt(base, path) {
      try {
        return git(["show", `${base}:${path}`]);
      } catch {
        return null;
      }
    },
  };

  // Puts the branch's copy back if the run is stopped while main's copy is in place.
  let reverted: { path: string; text: string } | null = null;
  const files: Files = {
    read(path) {
      try {
        return fs.readFileSync(`${repo}/${path}`, "utf8");
      } catch {
        return null;
      }
    },
    write(path, text) {
      reverted = reverted === null ? { path, text: fs.readFileSync(`${repo}/${path}`, "utf8") } : null;
      fs.writeFileSync(`${repo}/${path}`, text);
    },
    testDirectory: () => (fs.readdirSync(`${repo}/test`, { recursive: true, encoding: "utf8" }) as string[]).map((path) => `test/${path}`),
  };
  process.once("SIGINT", () => {
    if (reverted) fs.writeFileSync(`${repo}/${reverted.path}`, reverted.text);
    process.exit(130);
  });

  let ranTests = false;
  const runTests: RunTests = (testFiles) => {
    ranTests = true;
    const run = spawnSync("npx", ["vitest", "run", "--bail", "1", "--passWithNoTests", ...testFiles], { cwd: repo, stdio: "ignore" });
    if (run.error) throw run.error;
    return run.status === 0 ? "passed" : "failed";
  };

  let verdict: Verdict;
  try {
    verdict = checkUnpinnedChanges(tools, files, runTests);
  } catch (err) {
    verdict = { exitCode: 0, message: `unpinned-changes: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  // The test runs built the browser scripts from main's copy, so build them again from the branch.
  if (ranTests) spawnSync("node", ["scripts/build-client.ts"], { cwd: repo, stdio: "ignore" });
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`${verdict.message}\nunpinned-changes: took ${seconds}s.`);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("unpinned-changes.ts")) await main();
