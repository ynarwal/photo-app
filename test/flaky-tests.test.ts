import { describe, expect, it } from "vitest";
import { MARKER, flakyTests, planFlake, type Flake } from "../scripts/flaky-tests";

const NOW = new Date("2026-12-16T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const RUN_URL = "https://github.com/o/r/actions/runs/1";

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * DAY_MS).toISOString();
}

const REPORT = {
  suites: [
    {
      title: "upload.spec.ts",
      file: "upload.spec.ts",
      specs: [
        {
          file: "upload.spec.ts",
          title: "guest uploads a photo",
          ok: true,
          tests: [
            {
              status: "flaky",
              results: [
                { status: "failed", retry: 0, error: { message: "\u001b[31mTimeout\u001b[39m waiting for grid" } },
                { status: "passed", retry: 1 },
              ],
            },
          ],
        },
        {
          file: "upload.spec.ts",
          title: "guest sees the grid",
          ok: true,
          tests: [{ status: "expected", results: [{ status: "passed", retry: 0 }] }],
        },
      ],
      suites: [
        {
          title: "host",
          file: "upload.spec.ts",
          specs: [
            {
              file: "upload.spec.ts",
              title: "host deletes a photo",
              ok: false,
              tests: [
                {
                  status: "unexpected",
                  results: [
                    { status: "failed", retry: 0, error: { message: "boom" } },
                    { status: "failed", retry: 1, error: { message: "boom" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const FLAKE: Flake = { file: "upload.spec.ts", title: "guest uploads a photo", error: "Timeout", issueTitle: "Flaky e2e test: upload.spec.ts › guest uploads a photo" };

describe("flakyTests", () => {
  it("picks only the test that passed on its retry", () => {
    expect(flakyTests(REPORT)).toEqual([
      { file: "upload.spec.ts", title: "guest uploads a photo", error: "Timeout waiting for grid", issueTitle: "Flaky e2e test: upload.spec.ts › guest uploads a photo" },
    ]);
  });

  it("finds nothing in an empty report", () => {
    expect(flakyTests({})).toEqual([]);
  });
});

describe("planFlake", () => {
  it("files an unlabelled issue with the run link on the first flake", () => {
    const plan = planFlake(FLAKE, undefined, RUN_URL, NOW);
    expect(plan.action).toBe("create");
    if (plan.action !== "create") return;
    expect(plan.title).toBe(FLAKE.issueTitle);
    expect(plan.body).toContain(RUN_URL);
    expect(plan.body).toContain("e2e/upload.spec.ts");
    expect(plan.body).toContain(MARKER);
  });

  it("comments without ready when the last flake was over a week ago", () => {
    const plan = planFlake(FLAKE, { number: 7, labels: [], flakedAt: [daysAgo(8)] }, RUN_URL, NOW);
    expect(plan).toMatchObject({ action: "comment", number: 7, addReady: false });
    if (plan.action === "comment") expect(plan.body).toContain(RUN_URL);
  });

  it("adds ready on the second flake within a week", () => {
    const plan = planFlake(FLAKE, { number: 7, labels: [], flakedAt: [daysAgo(20), daysAgo(6)] }, RUN_URL, NOW);
    expect(plan).toMatchObject({ action: "comment", number: 7, addReady: true });
  });

  it("doesn't add ready again to an issue already queued or being built", () => {
    expect(planFlake(FLAKE, { number: 7, labels: ["ready"], flakedAt: [daysAgo(1)] }, RUN_URL, NOW)).toMatchObject({ addReady: false });
    expect(planFlake(FLAKE, { number: 7, labels: ["in-progress"], flakedAt: [daysAgo(1)] }, RUN_URL, NOW)).toMatchObject({ addReady: false });
  });
});
