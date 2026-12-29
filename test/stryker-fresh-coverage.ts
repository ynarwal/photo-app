import { afterAll } from "vitest";
import { type StrykerGlobal, takeFileCoverage, useLiveCoverage } from "./stryker-coverage.ts";

// Stryker's instrumented code records coverage on this global.
const STRYKER_GLOBAL = "__stryker__";

function strykerGlobal(): StrykerGlobal | undefined {
  return (globalThis as unknown as Record<string, StrykerGlobal | undefined>)[STRYKER_GLOBAL];
}

// This runs before the test file imports anything, so modules it loads for the first time record into the live object.
const atStart = strykerGlobal();
if (atStart) useLiveCoverage(atStart);

// Stryker's setup file comes first, so with after-hooks run in reverse this runs before Stryker's.
afterAll(() => {
  const stryker = strykerGlobal();
  if (stryker) takeFileCoverage(stryker);
});
