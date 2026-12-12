import { expect, it } from "vitest";
import { createUploadStatus } from "../src/client/_upload-status";

type Driver = { spoken: string[]; shown: string[]; step: (finished: number, total: number) => void };

function loadStatus(): Driver {
  const spoken: string[] = [];
  const shown: string[] = [];
  const element = (log: string[]) => ({
    hidden: true,
    text: "",
    get textContent() { return this.text; },
    set textContent(value: string) { this.text = value; log.push(value); },
    replaceChildren() {},
  });
  const show = createUploadStatus({
    status: element(shown),
    announcer: element(spoken),
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
  });
  const step = (finished: number, total: number) => show({ total, finished, failed: 0, blocked: 0, waitingOnLimit: false });
  return { spoken, shown, step };
}

it("announces only at the start, every quarter and the end of a 20 photo upload", async () => {
  const { spoken, shown, step } = await loadStatus();
  for (let done = 0; done < 20; done++) step(done, 20);
  step(20, 20);
  expect(shown).toHaveLength(21);
  expect(spoken).toEqual(["Uploading 1 of 20", "Uploading 6 of 20", "Uploading 11 of 20", "Uploading 16 of 20", "All 20 uploaded"]);
});

it("warns before leaving while photos are uploading and stops when done", async () => {
  const { step } = await loadStatus();
  const target = globalThis as { onbeforeunload?: unknown };
  step(0, 2);
  expect(typeof target.onbeforeunload).toBe("function");
  step(2, 2);
  expect(target.onbeforeunload).toBeNull();
});

it("announces a single photo at the start and the end", async () => {
  const { spoken, step } = await loadStatus();
  step(0, 1);
  step(1, 1);
  expect(spoken).toEqual(["Uploading 1 of 1", "All 1 uploaded"]);
});

it("calls onAllUploaded once when a batch finishes, not while uploading or after failures", () => {
  let buzzes = 0;
  const element = () => ({ hidden: true, textContent: "", replaceChildren() {} });
  const show = createUploadStatus({
    status: element(),
    announcer: element(),
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
    onAllUploaded: () => buzzes++,
  });
  show({ total: 2, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false });
  show({ total: 2, finished: 1, failed: 0, blocked: 0, waitingOnLimit: false });
  expect(buzzes).toBe(0);
  show({ total: 2, finished: 1, failed: 1, blocked: 0, waitingOnLimit: false });
  expect(buzzes).toBe(0);
  show({ total: 2, finished: 2, failed: 0, blocked: 0, waitingOnLimit: false });
  expect(buzzes).toBe(1);
});
