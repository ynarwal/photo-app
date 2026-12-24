// Finds copy that a branch changed or removed in src/ but that a test in test/ or e2e/ still expects word for word.
// Run by `npm test` after tests-not-removed, so a stale e2e assertion turns `test` red in minutes. Setup problems only warn.

export type Files = Record<string, string>;

export type Git = {
  mergeBase(): string | null;
  // The files in src/ that the branch changed or deleted, as they were at the base.
  changedSourceAt(base: string): Files;
  sourceNow(): Files;
  testsNow(): Files;
};

export type Verdict = { exitCode: 0 | 1; message: string };

const MIN_WORDS = 4;
const MIN_LENGTH = 20;
const REGEX_CAN_START = /[(,=:[!&|?{};+\-*%<>~^]$/;
// A line that checks the old words are gone is the opposite of stale.
const ASSERTS_ABSENCE = /\.not\./;

function decode(raw: string): string {
  return raw.replace(/\\u\{?([0-9a-fA-F]{4,6})\}?|\\(.)/g, (_, hex: string | undefined, char: string | undefined) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (char === "n") return "\n";
    if (char === "t") return "\t";
    return char ?? "";
  });
}

// Index just past a quoted string that starts at `start`, or -1 when it runs into a line end, as stray apostrophes in JSX text do.
function endOfQuoted(source: string, start: number): number {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i];
    if (char === "\\") i++;
    else if (char === quote) return i + 1;
    else if (char === "\n") return -1;
  }
  return -1;
}

function endOfRegex(source: string, start: number): number {
  let inClass = false;
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i];
    if (char === "\\") i++;
    else if (char === "[") inClass = true;
    else if (char === "]") inClass = false;
    else if (char === "/" && !inClass) return i + 1;
    else if (char === "\n") return -1;
  }
  return -1;
}

// Reads a template literal from its opening backtick. Returns its static text and the index after it; expressions are skipped.
function readTemplate(source: string, start: number, found: string[]): number {
  let text = "";
  let i = start + 1;
  while (i < source.length) {
    const char = source[i]!;
    if (char === "\\") {
      text += source.slice(i, i + 2);
      i += 2;
    } else if (char === "`") {
      found.push(...decode(text).split("\n"));
      return i + 1;
    } else if (char === "$" && source[i + 1] === "{") {
      found.push(...decode(text).split("\n"));
      text = "";
      i = readCode(source, i + 2, found, true);
    } else {
      text += char;
      i++;
    }
  }
  return i;
}

// Walks code, collecting every string's text, until the end or, inside `${...}`, the closing brace.
function readCode(source: string, start: number, found: string[], inExpression: boolean): number {
  let depth = 0;
  let last = "";
  let i = start;
  while (i < source.length) {
    const char = source[i]!;
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? source.length : end;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
    } else if (char === "/" && (last === "" || REGEX_CAN_START.test(last))) {
      const end = endOfRegex(source, i);
      i = end === -1 ? i + 1 : end;
      last = "/";
    } else if (char === '"' || char === "'") {
      const end = endOfQuoted(source, i);
      if (end !== -1) found.push(decode(source.slice(i + 1, end - 1)));
      i = end === -1 ? i + 1 : end;
      last = char;
    } else if (char === "`") {
      i = readTemplate(source, i, found);
      last = "`";
    } else {
      if (char === "{") depth++;
      if (char === "}" && inExpression && depth === 0) return i + 1;
      if (char === "}") depth--;
      if (!/\s/.test(char)) last = char;
      i++;
    }
  }
  return i;
}

// Text between JSX tags, line by line.
function jsxText(source: string): string[] {
  return [...source.matchAll(/>([^<>{}]+)</g)].flatMap((match) => match[1]!.split("\n"));
}

function isCopy(text: string): boolean {
  const words = text.split(/\s+/).filter((word) => /\p{L}/u.test(word));
  return words.length >= MIN_WORDS && text.length >= MIN_LENGTH;
}

// The strings in a source file long enough to be copy someone reads, rather than a short label like "Save".
export function copyIn(path: string, source: string): string[] {
  const found: string[] = [];
  readCode(source, 0, found, false);
  if (path.endsWith(".tsx")) found.push(...jsxText(source));
  return [...new Set(found.map((text) => text.trim()).filter(isCopy))];
}

type Stale = { text: string; from: string };

function staleCopy(changed: Files, now: Files): Stale[] {
  const allNow = Object.values(now).join("\n");
  const copyNow = new Set(Object.entries(now).flatMap(([path, source]) => copyIn(path, source)));
  const stale = new Map<string, Stale>();
  for (const [path, source] of Object.entries(changed)) {
    for (const text of copyIn(path, source)) {
      const isStillThere = copyNow.has(text) || allNow.includes(text);
      if (!isStillThere && !stale.has(text)) stale.set(text, { text, from: path });
    }
  }
  return [...stale.values()];
}

export function checkStaleCopy(git: Git): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "stale-copy: skipped, origin/main isn't available." };

  const stale = staleCopy(git.changedSourceAt(base), git.sourceNow());
  const problems: string[] = [];
  for (const [path, source] of Object.entries(git.testsNow()).sort(([a], [b]) => a.localeCompare(b))) {
    source.split("\n").forEach((line, index) => {
      if (ASSERTS_ABSENCE.test(line)) return;
      for (const { text, from } of stale) {
        if (line.includes(text)) problems.push(`  ${path}:${index + 1} still expects "${text}", which this branch changed or removed in ${from}.`);
      }
    });
  }
  if (problems.length === 0) return { exitCode: 0, message: `stale-copy: ok, no test expects any of the ${stale.length} string${stale.length === 1 ? "" : "s"} this branch changed or removed in src/.` };

  return {
    exitCode: 1,
    message: ["stale-copy: a test still expects words this branch changed in src/:", ...problems, "Change the test to the new words, or to the right ones if the old words were meant to stay."].join("\n"),
  };
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number };

async function main(): Promise<void> {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const repo = process.cwd();

  const git = (args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  const lines = (text: string) => text.split("\n").filter(Boolean);
  const isCode = (path: string) => /\.tsx?$/.test(path) && !path.endsWith(".generated.ts");
  const read = (paths: string[]) => {
    const existing = [...new Set(paths)].filter((path) => isCode(path) && fs.existsSync(`${repo}/${path}`) && fs.statSync(`${repo}/${path}`).isFile());
    return Object.fromEntries(existing.map((path) => [path, fs.readFileSync(`${repo}/${path}`, "utf8")]));
  };
  const working = (...dirs: string[]) => read(lines(git(["ls-files", "--cached", "--others", "--exclude-standard", "--", ...dirs])));

  const tools: Git = {
    mergeBase() {
      try {
        return git(["merge-base", "origin/main", "HEAD"]).trim() || null;
      } catch {
        return null;
      }
    },
    changedSourceAt(base) {
      const paths = lines(git(["diff", "--no-renames", "--name-only", "--diff-filter=MD", base, "--", "src"])).filter(isCode);
      return Object.fromEntries(paths.map((path) => [path, git(["show", `${base}:${path}`])]));
    },
    sourceNow: () => working("src"),
    testsNow: () => working("test", "e2e"),
  };

  let verdict: Verdict;
  try {
    verdict = checkStaleCopy(tools);
  } catch (err) {
    verdict = { exitCode: 0, message: `stale-copy: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("stale-copy.ts")) await main();
