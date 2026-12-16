import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";

const PICK_STEP = BUILDER.slice(BUILDER.indexOf("- id: pick"), BUILDER.indexOf("- id: pick") + 2000);

describe("the builder after a factory pull request merges", () => {
  it("reads the body only of a merged factory pull request", () => {
    expect(PICK_STEP).toContain(
      "github.event.pull_request.merged && startsWith(github.event.pull_request.head.ref, 'factory/issue-') && github.event.pull_request.body",
    );
  });

  it("puts the issue a partial pull request was part of back in ready", () => {
    expect(PICK_STEP).toContain("s/^Part of #([0-9]+)\\r?$/\\1/p");
    expect(PICK_STEP).toContain('gh issue edit "$partly_built" --repo "$REPO" --remove-label in-progress --add-label ready');
  });

  it("does that before deciding what to build next", () => {
    const resumeAt = PICK_STEP.indexOf("partly_built");
    expect(resumeAt).toBeGreaterThanOrEqual(0);
    expect(resumeAt).toBeLessThan(PICK_STEP.indexOf("in_flight"));
  });
});
