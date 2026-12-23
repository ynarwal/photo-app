import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/icons.ts", "!../src/fonts.ts", "!../src/**/*.generated.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const EVERY_SOURCE_FILE = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/**/*.generated.ts"], { query: "?raw", import: "default", eager: true });

const MAX_LINES = 300;
const MAX_LINE_LENGTH = 1500;

// Files already over the limit, at their current length. This list only shrinks.
const CEILINGS: Record<string, number> = {
  "../src/features/event-page/client/guest.ts": 778,
  "../src/features/event-page/client/viewer.ts": 635,
  "../src/features/event-page/client/upload.ts": 362,
};

function lineCount(source: string): number {
  const lines = source.split("\n");
  return source.endsWith("\n") ? lines.length - 1 : lines.length;
}

function tooLong(files: Record<string, string>, ceilings: Record<string, number>): string[] {
  return Object.entries(files).flatMap(([file, source]) => {
    const length = lineCount(source);
    const ceiling = ceilings[file];
    if (ceiling === undefined) return length > MAX_LINES ? [`${file} has ${length} lines, over ${MAX_LINES}`] : [];
    if (length > ceiling) return [`${file} has ${length} lines, over its ceiling of ${ceiling}`];
    if (length <= MAX_LINES) return [`${file} has ${length} lines, so remove it from CEILINGS`];
    return [];
  });
}

function embeddedFiles(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    source.split("\n").flatMap((line, i) => (line.length > MAX_LINE_LENGTH ? [`${file}:${i + 1} is ${line.length} characters long. Put the data in a file and import it, like public/fonts/ and images/.`] : [])),
  );
}

describe("line length", () => {
  it("keeps fonts, images and other data in files, since source text is parsed on every cold start and by every test", () => {
    expect(embeddedFiles(EVERY_SOURCE_FILE)).toEqual([]);
  });

  it("flags a line that holds a file", () => {
    const source = `const a = 1;\nconst FONT = "${"A".repeat(MAX_LINE_LENGTH)}";`;
    expect(embeddedFiles({ "a.ts": source })).toEqual([expect.stringMatching(/^a\.ts:2 is \d+ characters long\./)]);
  });
});

describe("file length", () => {
  it("reads source files and leaves out icons, fonts and generated files", () => {
    const files = Object.keys(SOURCE_FILES);
    expect(files).toContain("../src/index.ts");
    expect(files).not.toContain("../src/icons.ts");
    expect(files).not.toContain("../src/fonts.ts");
    expect(files.filter((file) => file.endsWith(".generated.ts"))).toEqual([]);
  });

  it("lists only files that exist", () => {
    const missing = Object.keys(CEILINGS).filter((file) => !(file in SOURCE_FILES));
    expect(missing).toEqual([]);
  });

  it(`keeps every source file at ${MAX_LINES} lines or under its ceiling`, () => {
    expect(tooLong(SOURCE_FILES, CEILINGS)).toEqual([]);
  });

  it("flags a long file and passes a short one", () => {
    const short = "line\n".repeat(MAX_LINES);
    const long = "line\n".repeat(MAX_LINES + 1);
    expect(tooLong({ "a.ts": short }, {})).toEqual([]);
    expect(tooLong({ "a.ts": long }, {})).toEqual([`a.ts has ${MAX_LINES + 1} lines, over ${MAX_LINES}`]);
  });

  it("flags a listed file that grows past its ceiling or drops under the limit", () => {
    const ceilings = { "a.ts": 400 };
    expect(tooLong({ "a.ts": "line\n".repeat(400) }, ceilings)).toEqual([]);
    expect(tooLong({ "a.ts": "line\n".repeat(401) }, ceilings)).toEqual(["a.ts has 401 lines, over its ceiling of 400"]);
    expect(tooLong({ "a.ts": "line\n".repeat(MAX_LINES) }, ceilings)).toEqual([`a.ts has ${MAX_LINES} lines, so remove it from CEILINGS`]);
  });
});
