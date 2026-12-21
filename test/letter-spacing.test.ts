import { expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const TIGHTEST_EM = -0.04;

it("never tracks text tighter than -0.04em", () => {
  const tooTight = Object.entries(SOURCE_FILES).flatMap(([file, source]) =>
    Array.from(source.matchAll(/letter-spacing:\s*(-?\d*\.?\d+)em/g))
      .filter((match) => Number(match[1]) < TIGHTEST_EM)
      .map((match) => `${file}: ${match[0]}`),
  );
  expect(tooTight).toEqual([]);
});
