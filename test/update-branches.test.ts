import { describe, expect, it } from "vitest";
import SOURCE from "../.github/workflows/update-branches.yml?raw";
import FACTORY_DOC from "../docs/factory.md?raw";

describe("the update-branches workflow", () => {
  it("runs when main moves and when a pull request turns auto-merge on", () => {
    expect(SOURCE).toMatch(/  push:\n    branches: \[main\]\n/);
    expect(SOURCE).toMatch(/  pull_request:\n    types: \[auto_merge_enabled\]\n/);
  });

  it("updates only open pull requests with auto-merge on that are behind main", () => {
    expect(SOURCE).toContain("select(.autoMergeRequest != null and .isCrossRepository == false)");
    expect(SOURCE).toContain('gh api "repos/${REPO}/compare/main...${head}" --jq \'.behind_by\'');
    expect(SOURCE).toContain('if [ "$behind" = "0" ]; then echo "#$number is up to date."; continue; fi');
    expect(SOURCE).toContain('gh api -X PUT "repos/${REPO}/pulls/${number}/update-branch" -f expected_head_sha="$head"');
  });

  it("updates with the factory App's token, so the new commit reruns the checks", () => {
    expect(SOURCE).toContain("GH_TOKEN: ${{ steps.app.outputs.token }}");
    expect(SOURCE).not.toContain("GITHUB_TOKEN }}");
  });

  it("is described in docs/factory.md", () => {
    expect(FACTORY_DOC).toContain("tested on top of the latest `main` before it merges");
    expect(FACTORY_DOC).toContain(".github/workflows/update-branches.yml");
  });
});
