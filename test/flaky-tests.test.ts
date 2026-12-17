import { describe, expect, it } from "vitest";
import { MARKER, flakyTests, planFlake, type Flake } from "../scripts/flaky-tests";

const RUN_URL = "https://github.com/o/r/actions/runs/1";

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
  it("files a ready issue on the first flake, so the builder fixes it straight away", () => {
    const plan = planFlake(FLAKE, undefined, RUN_URL);
    expect(plan.action).toBe("create");
    if (plan.action !== "create") return;
    expect(plan.title).toBe(FLAKE.issueTitle);
    expect(plan.labels).toEqual(["ready"]);
  });

  it("puts the spec, the error, the run link and the marker in the new issue", () => {
    const plan = planFlake(FLAKE, undefined, RUN_URL);
    expect(plan.body).toContain("e2e/upload.spec.ts");
    expect(plan.body).toContain(FLAKE.error);
    expect(plan.body).toContain(RUN_URL);
    expect(plan.body).toContain(MARKER);
  });

  it("comments on the open issue when the test flakes again, without touching its labels", () => {
    const plan = planFlake(FLAKE, 7, RUN_URL);
    expect(plan).toEqual({ action: "comment", number: 7, body: expect.any(String) });
    expect(plan).not.toHaveProperty("labels");
  });

  it("puts the new error, the run link and the marker in the comment", () => {
    const plan = planFlake({ ...FLAKE, error: "Error: UNIQUE constraint failed: photos.id" }, 7, RUN_URL);
    expect(plan.body).toContain("UNIQUE constraint failed: photos.id");
    expect(plan.body).toContain(RUN_URL);
    expect(plan.body).toContain(MARKER);
  });
});
