import { afterAll } from "vitest";
import { type StrykerGlobal, takeFileCoverage } from "./stryker-coverage.ts";

// Stryker's instrumented code records coverage on this global.
const STRYKER_GLOBAL = "__stryker__";

// Stryker's setup file comes first, so with after-hooks run in reverse this runs before Stryker's.
afterAll(() => {
  const stryker = (globalThis as unknown as Record<string, StrykerGlobal | undefined>)[STRYKER_GLOBAL];
  if (stryker) takeFileCoverage(stryker);
});
