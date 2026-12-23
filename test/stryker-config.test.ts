import { describe, expect, it } from "vitest";
import config from "../stryker.config.json";

describe("the mutation run's config", () => {
  // The dry run collects coverage for every test in one process, which outgrows Node's default heap of about 4 GB.
  it("gives each test runner a heap big enough for the dry run", () => {
    const heapArg = config.testRunnerNodeArgs?.find((arg) => arg.startsWith("--max-old-space-size="));
    const heapMegabytes = Number(heapArg?.split("=")[1]);
    expect(heapMegabytes).toBeGreaterThanOrEqual(8192);
  });
});
