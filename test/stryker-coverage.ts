type Hits = Record<string, number>;
export type MutantCoverage = { static: Hits; perTest: Record<string, Hits> };
export type StrykerGlobal = { mutantCoverage?: MutantCoverage; liveCoverage?: MutantCoverage };

// Test files share a worker, so the instrumented code keeps writing to one coverage object for the whole run.
// Stryker copies that object into every file's results, which grows with the square of the file count and runs Node out of memory.
// Before Stryker's own afterAll reads it, swap in an object holding only this file's hits and empty the live one.
export function takeFileCoverage(stryker: StrykerGlobal): void {
  const live = stryker.liveCoverage ?? stryker.mutantCoverage;
  if (!live) return;
  stryker.liveCoverage = live;
  stryker.mutantCoverage = { static: live.static, perTest: live.perTest };
  live.static = {};
  live.perTest = {};
}

// Each instrumented module keeps whichever coverage object it finds the first time it runs.
// A module that first runs in a later file must find the live one, not the last file's copy, or its hits are lost.
export function useLiveCoverage(stryker: StrykerGlobal): void {
  if (stryker.liveCoverage) stryker.mutantCoverage = stryker.liveCoverage;
}
