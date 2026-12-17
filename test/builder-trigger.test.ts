import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";

const BUILD_JOB = BUILDER.slice(BUILDER.indexOf("\n  build:"), BUILDER.indexOf("\n    runs-on:", BUILDER.indexOf("\n  build:")));

describe("the builder's build job", () => {
  it("runs on a closed pull request only when it merged, since GitHub runs that pull request's own copy of this file", () => {
    expect(BUILD_JOB).toContain(
      "(github.event_name != 'pull_request' || (github.event.pull_request.merged && github.event.pull_request.head.repo.full_name == github.repository))",
    );
  });
});
