import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const MAP = Object.values(import.meta.glob<string>("../docs/map.md", { query: "?raw", import: "default", eager: true }))[0]!;

// An entry line looks like "- `src/a.ts`, `src/b.ts`: what they are for".
function mappedFiles(map: string): string[] {
  return map.split("\n").flatMap((line) => {
    const entry = /^- (`src\/[^`]+`(?:, `src\/[^`]+`)*):/.exec(line);
    if (!entry) return [];
    return [...entry[1]!.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
  });
}

function mapProblems(files: string[], map: string): string[] {
  const mapped = mappedFiles(map);
  const missing = files.filter((file) => !mapped.includes(file)).map((file) => `${file} has no line in docs/map.md`);
  const stale = mapped.filter((file) => !files.includes(file)).map((file) => `docs/map.md names ${file}, which doesn't exist`);
  return [...missing, ...stale];
}

const files = Object.keys(SOURCE_FILES).map((file) => file.replace(/^\.\.\//, ""));

describe("docs/map.md", () => {
  it("reads the source files and the map", () => {
    expect(files).toContain("src/index.ts");
    expect(files).toContain("src/features/event-page/client/guest.ts");
    expect(mappedFiles(MAP)).toContain("src/index.ts");
  });

  it("has a line for every source file and only for files that exist", () => {
    expect(mapProblems(files, MAP)).toEqual([]);
  });

  it("names a source file that has no line", () => {
    const map = "- `src/a.ts`: the first file.";
    expect(mapProblems(["src/a.ts", "src/b.ts"], map)).toEqual(["src/b.ts has no line in docs/map.md"]);
  });

  it("names a line for a file that doesn't exist", () => {
    const map = "- `src/a.ts`: the first file.\n- `src/gone.ts`: a deleted file.";
    expect(mapProblems(["src/a.ts"], map)).toEqual(["docs/map.md names src/gone.ts, which doesn't exist"]);
  });

  it("lets one line name several files", () => {
    const map = "- `src/a.generated.ts`, `src/b.generated.ts`: generated files.";
    expect(mapProblems(["src/a.generated.ts", "src/b.generated.ts"], map)).toEqual([]);
  });
});
