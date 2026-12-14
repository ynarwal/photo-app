import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "../test/**/*.{ts,tsx}", "../scripts/**/*.{ts,tsx}", "../e2e/**/*.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});

// Anchored to the start of a line so it can't match inside a string or regex.
const TIGHT_ASSIGNMENT = /^\s*(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*(?:\s*:[^=]*)?\s*=[^\s=>]/;
const IMPORT_FROM = /^import\s[^;]*?\sfrom\s+["']([^"']+)["']/gm;

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

function tightAssignments(file: string, source: string): string[] {
  return source
    .split("\n")
    .flatMap((line, i) => (TIGHT_ASSIGNMENT.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []));
}

function duplicateImports(file: string, source: string): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  for (const match of source.matchAll(IMPORT_FROM)) {
    const module = match[1]!;
    if (seen.has(module)) found.push(`${file}:${lineOf(source, match.index)}: second import from "${module}"`);
    seen.add(module);
  }
  return found;
}

describe("formatting", () => {
  it("reads files from every checked folder", () => {
    const files = Object.keys(SOURCE_FILES);
    for (const folder of ["../src/", "./", "../scripts/", "../e2e/"]) {
      expect(files.some((file) => file.startsWith(folder)), folder).toBe(true);
    }
  });

  it("puts a space after = in every assignment", () => {
    const found = Object.entries(SOURCE_FILES).flatMap(([file, source]) => tightAssignments(file, source));
    expect(found).toEqual([]);
  });

  it("imports each module once per file", () => {
    const found = Object.entries(SOURCE_FILES).flatMap(([file, source]) => duplicateImports(file, source));
    expect(found).toEqual([]);
  });

  it("flags a missing space after = and passes a spaced one", () => {
    expect(tightAssignments("a.ts", ["const PATTERN =/^x$/;", "  let count: number =1;", "export const NAME =\"x\";"].join("\n"))).toEqual([
      "a.ts:1: const PATTERN =/^x$/;",
      "a.ts:2: let count: number =1;",
      'a.ts:3: export const NAME ="x";',
    ]);
    expect(tightAssignments("a.ts", ["const PATTERN = /^x$/;", "let count: number = 1;", "const f: () => void = g;", 'const s = "a =b";'].join("\n"))).toEqual([]);
  });

  it("flags a second import from the same module and passes distinct ones", () => {
    const twice = ['import { a } from "./zip";', "import {", "  b,", '} from "./zip";'].join("\n");
    expect(duplicateImports("a.ts", twice)).toEqual(['a.ts:2: second import from "./zip"']);
    const once = ['import { a, b } from "./zip";', 'import raw from "./zip?raw";', 'import { c } from "./html";'].join("\n");
    expect(duplicateImports("a.ts", once)).toEqual([]);
  });
});
