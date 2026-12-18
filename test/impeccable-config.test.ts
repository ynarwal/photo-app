import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";
import CONFIG from "../.impeccable/config.json?raw";

const REPO_FILES = Object.keys(import.meta.glob(["../src/**/*.{ts,tsx}", "./**/*.ts", "../e2e/**/*.ts"])).map((path) =>
  path.startsWith("./") ? `test/${path.slice(2)}` : path.slice(3),
);

type Exception = { rule: string; files?: string[]; reason?: string };
const EXCEPTIONS: Exception[] = JSON.parse(CONFIG).detector.ignoreValues;

describe("the impeccable config", () => {
  it("only makes exceptions for files that exist", () => {
    const named = EXCEPTIONS.flatMap((exception) => exception.files ?? []);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((file) => !REPO_FILES.includes(file))).toEqual([]);
  });

  it("skips the tests, which name fonts and colours that no page shows", () => {
    expect(JSON.parse(CONFIG).detector.ignoreFiles).toEqual(["test/**", "e2e/**"]);
    const named = EXCEPTIONS.flatMap((exception) => exception.files ?? []);
    expect(named.filter((file) => !file.startsWith("src/"))).toEqual([]);
  });

  it("gives a reason for every exception", () => {
    expect(EXCEPTIONS.filter((exception) => !exception.reason)).toEqual([]);
  });

  it("is kept from rewriting the product record, the design file or itself during a build", () => {
    expect(BUILDER).toContain("Never run its `init`, `update` or `design-compact`");
  });
});
