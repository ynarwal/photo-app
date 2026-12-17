import { describe, expect, it } from "vitest";
import SOURCE from "../.github/workflows/guard.yml?raw";

describe("the guard workflow", () => {
  it("keeps the checkout's token, because fetching a pull request's head from a private repo needs it", () => {
    expect(SOURCE).toContain('git fetch --no-tags origin "+refs/pull/$number/head:refs/remotes/pr/head"');
    expect(SOURCE).not.toContain("persist-credentials: false");
  });
});
