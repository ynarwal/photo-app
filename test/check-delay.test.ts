import { expect, it } from "vitest";
import { checkDelayMs } from "../src/features/event-page/client/_check-delay";

it("checks every 15 seconds for the first 4 empty checks, then doubles up to 2 minutes", () => {
  const delays = [0, 1, 2, 3, 4, 5, 6, 7, 8, 50].map(checkDelayMs);
  expect(delays).toEqual([15000, 15000, 15000, 15000, 30000, 60000, 120000, 120000, 120000, 120000]);
});
