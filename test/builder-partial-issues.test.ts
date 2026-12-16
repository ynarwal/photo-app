import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";

const RESUME_JOB = BUILDER.slice(BUILDER.indexOf("\n  resume:\n"), BUILDER.indexOf("\n  build:\n"));

describe("the builder after a factory pull request merges", () => {
  it("has a job that runs only for a merged factory pull request", () => {
    expect(RESUME_JOB).toContain("github.event.pull_request.merged &&");
    expect(RESUME_JOB).toContain("startsWith(github.event.pull_request.head.ref, 'factory/issue-')");
  });

  it("puts the issue a partial pull request was part of back in ready", () => {
    expect(RESUME_JOB).toContain("s/^Part of #([0-9]+)\\r?$/\\1/p");
    expect(RESUME_JOB).toContain('gh issue edit "$partly_built" --repo "$GITHUB_REPOSITORY" --remove-label in-progress --add-label ready');
  });

  it("does it outside the build queue, where a newer run would cancel a pending one", () => {
    expect(RESUME_JOB).not.toContain("concurrency:");
  });

  it("relabels as the App, so the label change starts the builder", () => {
    expect(RESUME_JOB).toContain("GH_TOKEN: ${{ steps.app.outputs.token }}");
  });
});
