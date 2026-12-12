import { describe, expect, it } from "vitest";

const SPECS = import.meta.glob<string>("../e2e/**/*.spec.ts", { query: "?raw", import: "default", eager: true });

describe("e2e specs", () => {
  it("import test from the shared fixture that fails on browser errors", () => {
    expect(Object.keys(SPECS).length).toBeGreaterThan(10);
    const bypassing = Object.entries(SPECS)
      .filter(([, text]) => /from "@playwright\/test"/.test(text))
      .map(([path]) => path);
    expect(bypassing).toEqual([]);
  });
});
