import { describe, expect, it } from "vitest";

const WORKFLOWS = import.meta.glob<string>("../.github/workflows/*.yml", { query: "?raw", import: "default", eager: true });

const IMAGE = /mcr\.microsoft\.com\/playwright[^\s"']*/g;
const RUNS_PLAYWRIGHT = /npx playwright test|new-tests-fail-on-main\.ts --e2e/;
const INSTALL = "npx playwright install chromium";
const WORKFLOWS_RUNNING_THE_SUITE = ["../.github/workflows/ci.yml", "../.github/workflows/e2e-scheduled.yml"];

function jobsOf(source: string): [string, string][] {
  const jobsSection = source.slice(source.indexOf("\njobs:\n"));
  return jobsSection
    .split(/\n(?=  [\w-]+:\n)/)
    .slice(1)
    .map((job) => [job.slice(2, job.indexOf(":")), job]);
}

function playwrightJobs(file: string): [string, string][] {
  return jobsOf(WORKFLOWS[file] ?? "").filter(([, job]) => RUNS_PLAYWRIGHT.test(job));
}

function browserSetupProblems(job: string): string[] {
  const install = job.indexOf(INSTALL);
  const npmCi = job.indexOf("run: npm ci");
  const firstRun = job.search(RUNS_PLAYWRIGHT);
  const installsAfterNpmCi = npmCi !== -1 && install > npmCi;
  const installsBeforeFirstRun = install !== -1 && install < firstRun;
  const problems: string[] = [];
  if (!job.includes("\n    runs-on: renga\n")) problems.push("not on renga");
  if (job.includes("\n    container:")) problems.push("runs in a container");
  if (!installsAfterNpmCi) problems.push(`no ${INSTALL} after npm ci`);
  if (!installsBeforeFirstRun) problems.push(`no ${INSTALL} before Playwright runs`);
  if (/--with-deps|install-deps/.test(job)) problems.push("installs system packages");
  return problems;
}

function namedImages(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([file, source]) => [...source.matchAll(IMAGE)].map((match) => `${file}: ${match[0]}`));
}

const CONTAINER_JOB = [
  "  e2e:",
  "    runs-on: ubuntu-latest",
  "    container:",
  "      image: mcr.microsoft.com/playwright:v1.0.0-noble",
  "    steps:",
  "      - run: npm ci",
  "      - run: npx playwright test",
  "",
].join("\n");

const RENGA_JOB = [
  "  e2e:",
  "    runs-on: renga",
  "    steps:",
  "      - run: npm ci",
  `      - run: ${INSTALL}`,
  "      - run: npx playwright test",
  "",
].join("\n");

describe("Playwright in workflows", () => {
  it("runs on renga with Chromium installed first, in every workflow that runs the e2e suite", () => {
    for (const file of WORKFLOWS_RUNNING_THE_SUITE) {
      const jobs = playwrightJobs(file);
      expect(jobs.length, file).toBeGreaterThan(0);
      for (const [name, job] of jobs) {
        expect(browserSetupProblems(job), `${file} ${name}`).toEqual([]);
      }
    }
  });

  it("runs on renga with Chromium installed first, in every workflow that runs Playwright, including the builder and fixer", () => {
    const runningPlaywright = Object.keys(WORKFLOWS).filter((file) => playwrightJobs(file).length > 0);
    expect(runningPlaywright).toEqual(expect.arrayContaining(["../.github/workflows/builder.yml", "../.github/workflows/fixer.yml"]));
    for (const file of runningPlaywright) {
      for (const [name, job] of playwrightJobs(file)) {
        expect(browserSetupProblems(job), `${file} ${name}`).toEqual([]);
      }
    }
  });

  it("never names Playwright's Docker image, so no image tag can fall behind the locked version", () => {
    expect(namedImages(WORKFLOWS)).toEqual([]);
  });

  it("flags a Docker image left behind", () => {
    const files = { "x.yml": "    container:\n      image: mcr.microsoft.com/playwright:v1.0.0-noble" };
    expect(namedImages(files)).toEqual(["x.yml: mcr.microsoft.com/playwright:v1.0.0-noble"]);
  });

  it("flags a job that runs Playwright in a container without installing the browser", () => {
    expect(browserSetupProblems(CONTAINER_JOB)).toEqual([
      "not on renga",
      "runs in a container",
      `no ${INSTALL} after npm ci`,
      `no ${INSTALL} before Playwright runs`,
    ]);
  });

  it("flags a browser installed before npm ci, which would fetch the latest Playwright instead of the locked one", () => {
    const early = RENGA_JOB.replace(`      - run: npm ci\n      - run: ${INSTALL}\n`, `      - run: ${INSTALL}\n      - run: npm ci\n`);
    expect(browserSetupProblems(early)).toEqual([`no ${INSTALL} after npm ci`]);
  });

  it("flags a browser installed with its system packages, which a renga job can't install", () => {
    const withDeps = RENGA_JOB.replace(INSTALL, `${INSTALL} --with-deps`);
    expect(browserSetupProblems(withDeps)).toEqual(["installs system packages"]);
  });

  it("accepts a job on renga that installs Chromium after npm ci and before the tests", () => {
    expect(browserSetupProblems(RENGA_JOB)).toEqual([]);
  });

  it("runs the whole suite when a workflow that runs it changes", () => {
    const pattern = WORKFLOWS["../.github/workflows/ci.yml"]?.match(/grep -qE '([^']+)' <<<"\$changed"/)?.[1] ?? "";
    expect(pattern).not.toBe("");
    const fullSuite = new RegExp(pattern, "m");
    for (const file of WORKFLOWS_RUNNING_THE_SUITE) {
      expect(fullSuite.test(file.replace("../", "")), file).toBe(true);
    }
  });

  it("runs the builder's and fixer's steps with bash -e", () => {
    for (const file of ["../.github/workflows/builder.yml", "../.github/workflows/fixer.yml"]) {
      expect(WORKFLOWS[file], file).toContain("    defaults:\n      run:\n        shell: bash -e {0}\n");
    }
  });

  it("installs no system packages and caches no browser in any workflow, since the renga image has both", () => {
    for (const [file, source] of Object.entries(WORKFLOWS)) {
      expect(source, file).not.toMatch(/--with-deps|install-deps|ms-playwright/);
    }
  });
});
