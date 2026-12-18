import { expect, it } from "vitest";
import CI from "../.github/workflows/ci.yml?raw";
import SCHEDULED from "../.github/workflows/e2e-scheduled.yml?raw";

const runners = (workflow: string) => /\bshard: \[([^\]]+)\]/.exec(workflow)![1]!.split(", ").map(Number);
const splits = (workflow: string) => [...workflow.matchAll(/--shard="?[^\s/]*(?:\{\{[^}]*\}\})?\/(\d+)/g)].map((match) => Number(match[1]));

it("splits the end-to-end tests into as many parts as there are runners, so no part is left out", () => {
  for (const [workflow, commands] of [[CI, 1], [SCHEDULED, 2]] as const) {
    const count = runners(workflow).length;
    expect(runners(workflow)).toEqual(Array.from({ length: count }, (_, index) => index + 1));
    expect(splits(workflow)).toEqual(Array.from({ length: commands }, () => count));
  }
});

it("expects a report from every runner of the scheduled suite", () => {
  const count = runners(SCHEDULED).length;
  expect(SCHEDULED).toContain(`steps.merge.outputs.reports != '${count}'`);
  expect(SCHEDULED).toContain(`of ${count} shards wrote a report`);
});
