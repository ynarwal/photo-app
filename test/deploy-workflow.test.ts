import { describe, expect, it } from "vitest";
import CI_SOURCE from "../.github/workflows/ci.yml?raw";

function deploySteps(source: string): string[] {
  const deployJob = source.slice(source.indexOf("\n  deploy:"));
  return deployJob.split("\n      - ").slice(1);
}

describe("the deploy job in ci.yml", () => {
  const steps = deploySteps(CI_SOURCE);
  const healthIndex = steps.findIndex((step) => step.includes("/health"));
  const uploadIndex = steps.findIndex((step) => step.includes("npm run smoke"));
  const rollbackIndex = steps.findIndex((step) => step.includes("wrangler rollback"));

  it("runs the upload smoke test after the health check", () => {
    expect(healthIndex).toBeGreaterThan(-1);
    expect(uploadIndex).toBeGreaterThan(healthIndex);
  });

  it("rolls back when the upload smoke test fails", () => {
    expect(rollbackIndex).toBeGreaterThan(uploadIndex);
    expect(steps[uploadIndex]).toContain("id: upload-smoke");
    expect(steps[rollbackIndex]).toContain("steps.upload-smoke.outcome == 'failure'");
  });

  it("gives the smoke test the production site and the smoke event links", () => {
    expect(steps[uploadIndex]).toContain("SMOKE_SITE_URL: https://photos.ynarwal.com");
    expect(steps[uploadIndex]).toContain("SMOKE_EVENT_LINK: ${{ secrets.SMOKE_EVENT_LINK }}");
    expect(steps[uploadIndex]).toContain("SMOKE_OTHER_EVENT_LINK: ${{ secrets.SMOKE_OTHER_EVENT_LINK }}");
  });
});
