import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const ICON_DEFINITION = /^\s*(export\s+)?const\s+[A-Z0-9_]+_ICON\b/m;

describe("icons", () => {
  it("are defined in src/icons.ts and in no other source file", () => {
    const definers = Object.entries(SOURCE_FILES)
      .filter(([, text]) => ICON_DEFINITION.test(text))
      .map(([path]) => path);
    expect(definers).toEqual(["../src/icons.ts"]);
  });

  it("define each icon name once", () => {
    const names = [...SOURCE_FILES["../src/icons.ts"]!.matchAll(/^export const ([A-Z0-9_]+_ICON)\b/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(10);
    expect(new Set(names).size).toBe(names.length);
  });
});
