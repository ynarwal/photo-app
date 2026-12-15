import { expect, it } from "vitest";

it("fails on purpose, to check the reviewer skips a commit whose test check failed", () => {
  expect(1).toBe(2);
});
