import { expect, it } from "vitest";
import workflow from "../.github/workflows/mutation-scheduled.yml?raw";

it("files an issue when the mutation run stops before scoring, so a broken run can't go unnoticed", () => {
  const start = workflow.indexOf("if [ ! -s reports/mutation/mutation.json ]");
  const stoppedEarly = workflow.slice(start, workflow.indexOf("\n          fi", start));
  expect(stoppedEarly).toContain("gh issue create");
  expect(stoppedEarly.trimEnd()).toMatch(/exit 1$/);
});
