import { describe, expect, it } from "vitest";

const WORKFLOWS = import.meta.glob<string>("../.github/workflows/*.yml", { query: "?raw", import: "default", eager: true });

const JOBS_ON_GITHUBS_RUNNERS = ["ci.yml deploy", "reviewer.yml review"];

function jobsOf(source: string): [string, string][] {
  const jobsSection = source.slice(source.indexOf("\njobs:\n"));
  return jobsSection
    .split(/\n(?=  [\w-]+:\n)/)
    .slice(1)
    .map((job) => [job.slice(2, job.indexOf(":")), job]);
}

function runnerOf(job: string): string {
  return job.match(/\n    runs-on: (.+)\n/)?.[1] ?? "no runs-on";
}

const JOBS = Object.entries(WORKFLOWS).flatMap(([path, source]) => {
  const file = path.replace("../.github/workflows/", "");
  return jobsOf(source).map(([name, job]) => ({ name: `${file} ${name}`, job }));
});

describe("where workflow jobs run", () => {
  it("runs every job on renga except ci.yml's deploy, which keeps the Cloudflare token off renga, and the reviewer, which would hold a slot while it waits", () => {
    const runners = Object.fromEntries(JOBS.map(({ name, job }) => [name, runnerOf(job)]));
    const expected = Object.fromEntries(JOBS.map(({ name }) => [name, JOBS_ON_GITHUBS_RUNNERS.includes(name) ? "ubuntu-latest" : "renga"]));
    expect(Object.keys(runners)).toEqual(expect.arrayContaining([...JOBS_ON_GITHUBS_RUNNERS, "ci.yml test", "ci.yml e2e"]));
    expect(runners).toEqual(expected);
  });
});
