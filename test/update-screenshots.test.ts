import { describe, expect, it } from "vitest";
import WORKFLOW from "../.github/workflows/update-screenshots.yml?raw";

const TAKE = WORKFLOW.slice(WORKFLOW.indexOf("\n  take:"), WORKFLOW.indexOf("\n  commit:"));
const COMMIT = WORKFLOW.slice(WORKFLOW.indexOf("\n  commit:"));

describe("the Update screenshots workflow", () => {
  it("retakes the screenshots in the same image as the end-to-end tests", () => {
    expect(TAKE).toContain("image: mcr.microsoft.com/playwright:");
    expect(TAKE).toContain("npx playwright test e2e/snapshots.spec.ts --update-snapshots");
  });

  it("gives the job that runs the branch's code nothing that can write", () => {
    expect(WORKFLOW).toContain("permissions:\n  contents: read\n");
    expect(TAKE).toContain("persist-credentials: false");
    expect(TAKE).not.toContain("secrets.");
  });

  it("never runs on main and commits only the screenshots", () => {
    expect(TAKE).toContain("if: inputs.branch != 'main'");
    expect(COMMIT).toContain("needs: take");
    expect(COMMIT).toContain("git add -- 'e2e/snapshots.spec.ts-snapshots/*.png'");
    expect(COMMIT).not.toContain("npm ");
  });
});
