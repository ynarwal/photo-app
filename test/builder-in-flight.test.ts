import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";

const IN_FLIGHT_QUERY = BUILDER.split("\n").find((line) => line.includes("gh pr list") && line.includes("--label factory"));

describe("the builder's one-change-in-flight rule", () => {
  it("looks at open factory pull requests", () => {
    expect(IN_FLIGHT_QUERY).toContain("--state open");
  });

  it("doesn't wait behind a pull request parked for a human", () => {
    expect(IN_FLIGHT_QUERY).toContain('select(all(.labels[]; .name != "needs-human"))');
  });
});
