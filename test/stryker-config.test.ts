import { describe, expect, it } from "vitest";
import config from "../stryker.config.json";
import strykerVitestConfig from "../vitest.stryker.config.ts?raw";
import { type MutantCoverage, type StrykerGlobal, takeFileCoverage, useLiveCoverage } from "./stryker-coverage.ts";

describe("the mutation run's config", () => {
  // The dry run collects coverage for every test in one process, which outgrows Node's default heap of about 4 GB.
  it("gives each test runner a heap big enough for the dry run", () => {
    const heapArg = config.testRunnerNodeArgs?.find((arg) => arg.startsWith("--max-old-space-size="));
    const heapMegabytes = Number(heapArg?.split("=")[1]);
    expect(heapMegabytes).toBeGreaterThanOrEqual(8192);
  });

  it("hands Stryker each test file's own coverage", () => {
    expect(strykerVitestConfig).toContain("./test/stryker-fresh-coverage.ts");
  });
});

describe("takeFileCoverage", () => {
  it("leaves Stryker only the hits since the last file, and keeps them after later writes", () => {
    const live: MutantCoverage = { static: {}, perTest: { "a.test.ts#one": { "1": 1 } } };
    const stryker: StrykerGlobal = { mutantCoverage: live };

    takeFileCoverage(stryker);
    const firstFile = stryker.mutantCoverage;
    live.perTest["b.test.ts#two"] = { "2": 1 };
    takeFileCoverage(stryker);

    expect(firstFile?.perTest).toEqual({ "a.test.ts#one": { "1": 1 } });
    expect(stryker.mutantCoverage?.perTest).toEqual({ "b.test.ts#two": { "2": 1 } });
    expect(live.perTest).toEqual({});
  });

  it("does nothing before any instrumented code ran", () => {
    const stryker: StrykerGlobal = {};
    takeFileCoverage(stryker);
    expect(stryker).toEqual({});
  });
});

describe("useLiveCoverage", () => {
  // Stryker's instrumented modules keep the coverage object they find on their first hit, as this does.
  function firstRun(stryker: StrykerGlobal): MutantCoverage {
    stryker.mutantCoverage ??= { static: {}, perTest: {} };
    return stryker.mutantCoverage;
  }

  it("lets a module that first runs in a later file record hits Stryker reads for that file", () => {
    const stryker: StrykerGlobal = {};
    firstRun(stryker).perTest["a.test.ts#one"] = { "1": 1 };
    takeFileCoverage(stryker);

    useLiveCoverage(stryker);
    firstRun(stryker).perTest["b.test.ts#two"] = { "2": 1 };
    takeFileCoverage(stryker);

    expect(stryker.mutantCoverage?.perTest).toEqual({ "b.test.ts#two": { "2": 1 } });
  });

  it("does nothing before any file's coverage was taken", () => {
    const stryker: StrykerGlobal = {};
    useLiveCoverage(stryker);
    expect(stryker).toEqual({});
  });
});
