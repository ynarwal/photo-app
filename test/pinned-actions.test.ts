import { describe, expect, it } from "vitest";

const WORKFLOWS = import.meta.glob<string>("../.github/workflows/*.yml", { query: "?raw", import: "default", eager: true });

const USES_LINE = /^\s*(?:-\s*)?uses:\s*(\S+)/;
const FULL_SHA = /@[0-9a-f]{40}$/;

// Actions outside actions/* hold the factory App's token, so a moving tag could push to workflows.
function unpinned(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    source.split("\n").flatMap((line) => {
      const action = USES_LINE.exec(line)?.[1];
      if (action === undefined) return [];
      const isGitHubOwned = action.startsWith("actions/") || action.startsWith("./");
      if (isGitHubOwned || FULL_SHA.test(action)) return [];
      return [`${file}: ${action}`];
    }),
  );
}

describe("third-party workflow actions", () => {
  it("finds the workflow files", () => {
    expect(Object.keys(WORKFLOWS).length).toBeGreaterThan(0);
  });

  it("are pinned to a full commit SHA", () => {
    expect(unpinned(WORKFLOWS)).toEqual([]);
  });

  it("flags a tag that can move", () => {
    const files = { "x.yml": "      - uses: anthropics/claude-code-action@v1\n      - uses: actions/checkout@v7" };
    expect(unpinned(files)).toEqual(["x.yml: anthropics/claude-code-action@v1"]);
  });
});
