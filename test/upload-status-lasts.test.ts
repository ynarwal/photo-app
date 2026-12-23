import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createUploadStatus, type Counts } from "../src/features/event-page/client/_upload-status";

function startStatus() {
  const line = { hidden: true as boolean | string, textContent: "", replaceChildren() {} };
  const update = createUploadStatus({
    status: line,
    announcer: { hidden: false, textContent: "" },
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
  });
  const show = (counts: Partial<Counts>) => update({ total: 2, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false, ...counts });
  return { line, show };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("says the photos are up for 8 seconds", () => {
  const { line, show } = startStatus();
  show({ finished: 2 });
  vi.advanceTimersByTime(7999);
  expect(line.hidden).toBe(false);
  vi.advanceTimersByTime(1);
  expect(line.hidden).toBe(true);
});

it.each([{ finished: 1, failed: 1 }, { finished: 1, blocked: 1 }])("keeps a failed upload on screen until it is retried or removed: %o", (counts) => {
  const { line, show } = startStatus();
  show(counts);
  vi.advanceTimersByTime(60 * 60_000);
  expect(line.hidden).toBe(false);
  show({ total: 1, finished: 1 });
  vi.advanceTimersByTime(8000);
  expect(line.hidden).toBe(true);
});
