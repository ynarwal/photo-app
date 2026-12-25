import { expect, it } from "vitest";
import { afterThumbFailed } from "../src/features/event-page/client/_thumb-retry";

it("keeps retrying the guest's own just-uploaded photo, which still shows the phone's copy, however often it fails", () => {
  const steps = [0, 1, 2, 3, 10].map((tries) => afterThumbFailed({ tries, isOnline: true, hasPhoneCopy: true }));
  expect(steps).toEqual(["retry-soon", "retry-later", "retry-later", "retry-later", "retry-later"]);
  expect(afterThumbFailed({ tries: 5, isOnline: false, hasPhoneCopy: true })).toBe("retry-when-online");
});

it("gives up on another guest's photo after a retry online, or a retry once back online", () => {
  expect(afterThumbFailed({ tries: 0, isOnline: true, hasPhoneCopy: false })).toBe("retry-soon");
  expect(afterThumbFailed({ tries: 1, isOnline: true, hasPhoneCopy: false })).toBe("give-up");
  expect(afterThumbFailed({ tries: 1, isOnline: false, hasPhoneCopy: false })).toBe("retry-when-online");
  expect(afterThumbFailed({ tries: 2, isOnline: false, hasPhoneCopy: false })).toBe("give-up");
});
