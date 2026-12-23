import { describe, expect, it } from "vitest";
import SOURCE from "../.github/workflows/merge.yml?raw";
import CI_SOURCE from "../.github/workflows/ci.yml?raw";
import GUARD_SOURCE from "../.github/workflows/guard.yml?raw";
import REVIEWER_SOURCE from "../.github/workflows/reviewer.yml?raw";
import FACTORY_DOC from "../docs/factory.md?raw";

describe("the merge gate in merge.yml", () => {
  it("runs as main's copy when CI, Guard or the reviewer finishes", () => {
    expect(SOURCE).toMatch(/  workflow_run:\n    workflows: \[CI, Guard, Reviewer\]\n    types: \[completed\]\n/);
    expect(SOURCE).not.toMatch(/^  pull_request/m);
  });

  it("names the workflows by their real names", () => {
    expect(CI_SOURCE).toMatch(/^name: CI\n/);
    expect(GUARD_SOURCE).toMatch(/^name: Guard\n/);
    expect(REVIEWER_SOURCE).toMatch(/^name: Reviewer\n/);
  });

  it("is the only workflow that merges, so the reviewer can't merge before e2e passes", () => {
    expect(REVIEWER_SOURCE).not.toContain("gh pr merge");
  });

  it("checks open, non-draft pull requests from this repository", () => {
    expect(SOURCE).toContain('gh pr list --repo "$REPO" --base main --state open');
    expect(SOURCE).toContain("select(.isDraft == false and .isCrossRepository == false)");
  });

  it("requires the latest test, e2e, guard and factory/review results to pass on the head commit", () => {
    expect(SOURCE).toContain("ALL_PASSED: test=success e2e=success guard=success factory/review=success");
    expect(SOURCE).toContain(
      'results="test=$(latest_check test "$head") e2e=$(latest_check e2e "$head") guard=$(latest_check guard "$head") factory/review=$(latest_review "$head")"',
    );
    expect(SOURCE).toContain('if [ "$results" != "$ALL_PASSED" ]; then');
    expect(SOURCE).toContain('select(.app.slug == "github-actions")] | sort_by(.id) | last');
  });

  it("counts only the factory App's review status", () => {
    expect(SOURCE).toContain("BOT: ${{ vars.FACTORY_BOT }}");
    expect(SOURCE).toContain('select(.context == "factory/review" and .creator.login == $bot)] | sort_by(.id) | last');
  });

  it("merges only a branch that is up to date with main, and updates one that passed but is behind", () => {
    expect(SOURCE).toContain('behind=$(gh api "repos/${REPO}/compare/main...${head}" --jq \'.behind_by\')');
    expect(SOURCE).toContain('if [ "$behind" != "0" ]; then');
    expect(SOURCE).toContain('gh api -X PUT "repos/${REPO}/pulls/${number}/update-branch" -f expected_head_sha="$head"');
  });

  it("updates one branch at a time, oldest first, and passes over one that conflicts", () => {
    expect(SOURCE).toContain("sort_by(.number) | .[]");
    expect(SOURCE.match(/update-branch"/g)).toHaveLength(1);
    expect(SOURCE).toMatch(/for pr in \$waiting; do\n(.*\n){3} +if gh api -X PUT .*update-branch" .*; then break; fi\n/);
  });

  it("updates nothing while an up-to-date pull request is testing, but doesn't wait for one that failed or stopped", () => {
    expect(SOURCE).toContain('if [ "$behind" != "0" ] || [[ "$results" =~ =(failure|error|cancelled|timed_out) ]]; then continue; fi');
    expect(SOURCE).toContain('if [ "$(running_checks "$head")" != "0" ]; then testing="#$number"; fi');
    expect(SOURCE).toMatch(/if \[ -n "\$testing" \]; then .* exit "\$stuck"; fi\n +for pr in \$waiting; do/);
  });

  it("merges the exact commit it checked, with the factory App's token", () => {
    expect(SOURCE).toContain('gh pr merge "$number" --repo "$REPO" --squash --delete-branch --match-head-commit "$head"');
    expect(SOURCE).not.toContain("--auto");
    expect(SOURCE).toContain("GH_TOKEN: ${{ steps.app.outputs.token }}");
    expect(SOURCE).not.toContain("github.token");
    expect(SOURCE).not.toContain("GITHUB_TOKEN }}");
  });

  it("goes on to the other pull requests when GitHub refuses one, and still fails the run", () => {
    expect(SOURCE).toMatch(/gh pr merge .* \\\n +\|\| \{ echo "::error::Could not merge #\$number; trying the rest\."; stuck=1; \}\n +done\n/);
    expect(SOURCE).toMatch(/\n +done\n +exit "\$stuck"\n$/);
  });

  it("merges one pull request at a time and holds no production access", () => {
    expect(SOURCE).toMatch(/concurrency:\n  group: merge\n  cancel-in-progress: false\n/);
    expect(SOURCE).toContain("permissions: {}");
    expect(SOURCE).not.toMatch(/CLOUDFLARE_|environment:/);
  });

  it("is described in docs/factory.md", () => {
    expect(FACTORY_DOC).toContain(".github/workflows/merge.yml");
  });
});
