import { describe, expect, it } from "vitest";
import workflow from "../.github/workflows/ci.yml?raw";

function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z0-9-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("CI on a draft pull request", () => {
  it("skips every e2e job by skipping the one they all need", () => {
    expect(job("changes")).toContain("if: ${{ !github.event.pull_request.draft }}");
    for (const name of ["e2e-shard", "e2e-privacy", "e2e-new-tests"]) expect(job(name)).toContain("needs: changes");
  });

  it("fails the required e2e check, so skipped tests never count as a pass", () => {
    expect(job("e2e")).toContain("if: always()");
    expect(job("e2e")).toContain("IS_DRAFT: ${{ github.event.pull_request.draft }}");
    expect(job("e2e")).toMatch(/if \[ "\$IS_DRAFT" = true \]; then\n.*exit 1/);
  });

  it("starts a full run when the draft is marked ready", () => {
    expect(workflow).toContain("types: [opened, synchronize, reopened, ready_for_review]");
  });
});

it("cancels a pull request's older run, and never a deploy from main", () => {
  expect(workflow).toContain("group: ci-${{ github.event.pull_request.number || github.run_id }}\n  cancel-in-progress: true");
});
