import { expect, it } from "vitest";
import { createStorageKeeper } from "../src/features/event-page/client/_keep-storage";

it("asks the browser to keep the photos once, however many times photos are picked", () => {
  let asked = 0;
  const keep = createStorageKeeper({
    persist: async () => {
      asked++;
      return true;
    },
  });
  expect(asked).toBe(0);
  keep();
  keep();
  expect(asked).toBe(1);
});

it("does nothing in a browser without it, and copes with a refusal", async () => {
  expect(() => createStorageKeeper(undefined)()).not.toThrow();
  expect(() => createStorageKeeper({})()).not.toThrow();
  const keep = createStorageKeeper({ persist: () => Promise.reject(new Error("denied")) });
  expect(keep).not.toThrow();
  await Promise.resolve();
});
