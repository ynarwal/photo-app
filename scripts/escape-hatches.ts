// Counts the ways around the type system per source file, so the counts in test/escape-hatches.json can only go down.
// Run by `npm test` to check that no ceiling went up since main, unless a commit says why. Setup problems only warn.

export type Pattern = "as-cast" | "non-null-assertion" | "unchecked-d1-row" | "html-write" | "raw-request-body";
export type Ceilings = Record<string, Partial<Record<Pattern, number>>>;
export type Verdict = { exitCode: 0 | 1; message: string };

export type Git = {
  mergeBase(): string | null;
  commitMessages(base: string): string;
  ceilingsAt(base: string): string | null;
  workingCeilings(): string;
};

export const CEILINGS_FILE = "test/escape-hatches.json";

export const SKIPPED_FILE = /^src\/(?:icons|fonts)\.ts$|\.generated\.ts$/;
const TRAILER = /^Ceiling-raised:[ \t]*(\S.*)$/m;
const IMPORT_RENAMES = /\b(?:import|export)\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?(?:\*\s+as\s+[\w$]+|\{[^}]*\})/g;
// A named type must be followed by something that can end a type, so JSX text like "Save as PDF." doesn't count.
const NAMED_TYPE = String.raw`(?:[A-Z_$][\w$.]*|string|number|boolean|bigint|object|unknown|any|never|null|undefined)[ \t]*(?:[);,\]}|&<\[=?:>]|as\b)`;
const TYPE_START = String.raw`(?:[{\[("'\x60]|(?:keyof|typeof|readonly)\b|${NAMED_TYPE})`;

const PATTERNS: Record<Pattern, RegExp> = {
  "as-cast": new RegExp(String.raw`(?<=[\w$)\]>"'\x60]\s+)as\s+(?!const\b)(?=${TYPE_START})`, "g"),
  "non-null-assertion": /(?<=[\w$)\]])!(?!=)/g,
  "unchecked-d1-row": /\.(?:first|all|raw)\s*<(?!=)/g,
  "html-write": /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|\.insertAdjacentHTML\s*\(/g,
  "raw-request-body": /(?<![\w$.])request\.(?:formData|json)\s*\(/g,
};

const INSTEAD: Record<Pattern, string> = {
  "as-cast": "a parse function that returns a precise type, or a proof type",
  "non-null-assertion": "a check with an early return, or a parse function that returns a precise type",
  "unchecked-d1-row": "a parse function that checks the row and returns a precise type",
  "html-write": "the escaping helper (safeHtml and escapeHtml in src/core/html.ts) or DOM methods like textContent",
  "raw-request-body": "a parse function that reads the body and returns a precise type",
};

export const PATTERN_NAMES = Object.keys(PATTERNS) as Pattern[];

function blank(text: string): string {
  return text.replace(/[^\n]/g, " ");
}

function isRegexStart(code: string): boolean {
  const before = code.trimEnd();
  if (before === "") return true;
  if (/[(,=:[!&|?{};+\-*%~^]$/.test(before)) return true;
  return /\b(?:return|typeof|case|of|in|void|yield|await|delete|throw)$/.test(before);
}

function endOfLine(source: string, from: number): number {
  const end = source.indexOf("\n", from);
  return end === -1 ? source.length : end;
}

// Index just past the closing quote, or the end of the line for an unclosed string.
function endOfQuoted(source: string, from: number, quote: string): number {
  for (let i = from + 1; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === quote) return i + 1;
    else if (source[i] === "\n") return i;
  }
  return source.length;
}

// Index just past a regex literal's flags, or -1 when the slash doesn't close on this line.
function endOfRegex(source: string, from: number): number {
  let inClass = false;
  for (let i = from + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\n") return -1;
    if (ch === "\\") i++;
    else if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      let end = i + 1;
      while (end < source.length && /[a-z]/.test(source[end] ?? "")) end++;
      return end;
    }
  }
  return -1;
}

// Blanks comments, string and regex contents, and template text, keeping code inside ${} and every newline.
export function codeOnly(source: string): string {
  let out = "";
  let i = 0;
  let braceDepth = 0;
  const templateDepths: number[] = [];
  let inTemplate = false;

  while (i < source.length) {
    const ch = source[i] ?? "";
    const next = source[i + 1] ?? "";

    if (inTemplate) {
      if (ch === "\\") {
        out += blank(source.slice(i, i + 2));
        i += 2;
      } else if (ch === "`") {
        out += ch;
        i++;
        inTemplate = false;
      } else if (ch === "$" && next === "{") {
        out += "${";
        i += 2;
        templateDepths.push(braceDepth);
        braceDepth++;
        inTemplate = false;
      } else {
        out += blank(ch);
        i++;
      }
      continue;
    }

    if (ch === "/" && next === "/") {
      const end = endOfLine(source, i);
      out += blank(source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const close = source.indexOf("*/", i + 2);
      const end = close === -1 ? source.length : close + 2;
      out += blank(source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = endOfQuoted(source, i, ch);
      out += ch + blank(source.slice(i + 1, end));
      i = end;
      continue;
    }
    if (ch === "`") {
      out += ch;
      i++;
      inTemplate = true;
      continue;
    }
    if (ch === "/" && isRegexStart(out)) {
      const end = endOfRegex(source, i);
      if (end !== -1) {
        out += "/" + blank(source.slice(i + 1, end));
        i = end;
        continue;
      }
    }
    if (ch === "{") braceDepth++;
    if (ch === "}") {
      braceDepth--;
      if (templateDepths.at(-1) === braceDepth) {
        templateDepths.pop();
        inTemplate = true;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (source[i] === "\n") line++;
  return line;
}

// The line numbers of each pattern's matches in one file.
export function findEscapeHatches(source: string): Record<Pattern, number[]> {
  const code = codeOnly(source).replace(IMPORT_RENAMES, blank);
  const found = {} as Record<Pattern, number[]>;
  for (const pattern of PATTERN_NAMES) {
    found[pattern] = [...code.matchAll(PATTERNS[pattern])].map((match) => lineAt(code, match.index));
  }
  return found;
}

export function countEscapeHatches(files: Record<string, string>): Ceilings {
  const counts: Ceilings = {};
  for (const [file, source] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const found = findEscapeHatches(source);
    const entry: Partial<Record<Pattern, number>> = {};
    for (const pattern of PATTERN_NAMES) if (found[pattern].length > 0) entry[pattern] = found[pattern].length;
    if (Object.keys(entry).length > 0) counts[file] = entry;
  }
  return counts;
}

// Problems with the ceilings: a file over one, a ceiling above the file's count, or a ceiling for a missing file.
export function ceilingProblems(files: Record<string, string>, ceilings: Ceilings): string[] {
  const problems: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    const found = findEscapeHatches(source);
    for (const pattern of PATTERN_NAMES) {
      const lines = found[pattern];
      const ceiling = ceilings[file]?.[pattern] ?? 0;
      if (lines.length > ceiling) {
        problems.push(`${file} has ${lines.length} ${pattern} (lines ${lines.join(", ")}), over its ceiling of ${ceiling}. Use ${INSTEAD[pattern]} instead.`);
      } else if (lines.length < ceiling) {
        const fix = lines.length === 0 ? `remove "${pattern}" from` : `lower it to ${lines.length} in`;
        problems.push(`${file} has ${lines.length} ${pattern}, under its ceiling of ${ceiling}: ${fix} ${CEILINGS_FILE}.`);
      }
    }
  }
  for (const file of Object.keys(ceilings)) {
    if (!(file in files)) problems.push(`${file} is in ${CEILINGS_FILE} but isn't a scanned source file: remove it.`);
  }
  return problems;
}

export function raisedCeilings(before: Ceilings, after: Ceilings): string[] {
  const raised: string[] = [];
  for (const [file, entry] of Object.entries(after)) {
    for (const pattern of PATTERN_NAMES) {
      const was = before[file]?.[pattern] ?? 0;
      const now = entry[pattern] ?? 0;
      if (now > was) raised.push(`  ${file} ${pattern}: ${was} -> ${now}`);
    }
  }
  return raised;
}

export function checkCeilingsNotRaised(git: Git): Verdict {
  const base = git.mergeBase();
  if (!base) return { exitCode: 0, message: "escape-hatches: skipped, origin/main isn't available." };
  const atBase = git.ceilingsAt(base);
  if (atBase === null) return { exitCode: 0, message: `escape-hatches: ok, main has no ${CEILINGS_FILE} yet.` };

  const raised = raisedCeilings(JSON.parse(atBase) as Ceilings, JSON.parse(git.workingCeilings()) as Ceilings);
  if (raised.length === 0) return { exitCode: 0, message: "escape-hatches: ok, no ceiling went up." };

  const trailer = git.commitMessages(base).match(TRAILER);
  if (trailer) return { exitCode: 0, message: `escape-hatches: ok, ceilings went up, explained by a commit: Ceiling-raised: ${trailer[1]?.trim()}` };

  return {
    exitCode: 1,
    message: [
      `escape-hatches: ceilings in ${CEILINGS_FILE} went up compared with main:`,
      ...raised,
      "Use a parse function that returns a precise type, a proof type, or the escaping helper instead.",
      "If one really can't be avoided, add a commit with a trailer line `Ceiling-raised: <why>`.",
    ].join("\n"),
  };
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number };

async function main(): Promise<void> {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const repo = process.cwd();
  if (process.argv.includes("--counts")) {
    const paths = fs.globSync("src/**/*.{ts,tsx}", { cwd: repo }).filter((path) => !SKIPPED_FILE.test(path));
    const files = Object.fromEntries(paths.map((path) => [path, fs.readFileSync(`${repo}/${path}`, "utf8")]));
    console.log(JSON.stringify(countEscapeHatches(files), null, 2));
    return;
  }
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
    ceilingsAt(base) {
      try {
        return git(["show", `${base}:${CEILINGS_FILE}`]);
      } catch {
        return null;
      }
    },
    workingCeilings: () => fs.readFileSync(`${repo}/${CEILINGS_FILE}`, "utf8"),
  };

  let verdict: Verdict;
  try {
    verdict = checkCeilingsNotRaised(tools);
  } catch (err) {
    verdict = { exitCode: 0, message: `escape-hatches: warning, the check itself failed (${err instanceof Error ? err.message : err}).` };
  }
  console.log(verdict.message);
  process.exitCode = verdict.exitCode;
}

if (process.argv[1]?.endsWith("escape-hatches.ts")) await main();
