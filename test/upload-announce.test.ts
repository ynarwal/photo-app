import { expect, it } from "vitest";
import { createUploadStatus, sentShare } from "../src/features/event-page/client/_upload-status";

it("grows the bar's progress line with the share of photos sent", () => {
  const counts = { failed: 0, blocked: 0, waitingOnLimit: false };
  expect(sentShare({ ...counts, total: 0, finished: 0 })).toBe(0);
  expect(sentShare({ ...counts, total: 4, finished: 1 })).toBe(0.25);
  expect(sentShare({ ...counts, total: 4, finished: 4 })).toBe(1);

  const sent: string[] = [];
  const line = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({
    status: line,
    announcer: { ...line },
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
    bar: { style: { setProperty: (_name, value) => sent.push(value) } },
  });
  show({ ...counts, total: 2, finished: 1 });
  expect(sent).toEqual(["0.5"]);
});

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

it("says the connection is slow while uploading and goes back to the count after", () => {
  const { spoken, shown, show } = loadSlowDriver();
  const counts = { total: 2, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false };
  show({ ...counts, slow: true });
  show({ ...counts, slow: true });
  show({ ...counts, slow: false });
  const slow = "Slow connection. Your photos will keep trying.";
  expect(shown).toEqual([slow, slow, "Uploading 1 of 2"]);
  expect(spoken).toEqual([slow, "Uploading 1 of 2"]);
});

function loadSlowDriver() {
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
  return { spoken, shown, show };
}

it("says how many photos wait for signal, once, and goes back to the count when it returns", () => {
  const { spoken, shown, show } = loadSlowDriver();
  const counts = { total: 3, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false };
  show({ ...counts, waitingForSignal: 3, slow: true });
  show({ ...counts, waitingForSignal: 3 });
  show({ ...counts, finished: 2, waitingForSignal: 1 });
  show({ ...counts, finished: 2, waitingForSignal: 0 });
  const three = "3 photos waiting for signal";
  expect(shown).toEqual([three, three, "1 photo waiting for signal", "Uploading 3 of 3"]);
  expect(spoken).toEqual([three, "1 photo waiting for signal", "Uploading 3 of 3"]);
});

it("says photos that gave up are waiting too while there is no signal, instead of asking for a tap", () => {
  const { shown, show } = loadSlowDriver();
  show({ total: 2, finished: 0, failed: 2, blocked: 0, waitingOnLimit: false, waitingForSignal: 2 });
  expect(shown).toEqual(["2 photos waiting for signal"]);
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

function loadOriginalsDriver() {
  const spoken: string[] = [];
  const shown: string[] = [];
  let buzzes = 0;
  const element = (log: string[]) => ({
    hidden: true as boolean | string,
    text: "",
    get textContent() { return this.text; },
    set textContent(value: string) { this.text = value; log.push(value); },
    replaceChildren() {},
  });
  const status = element(shown);
  const show = createUploadStatus({
    status,
    announcer: element(spoken),
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
    onAllUploaded: () => buzzes++,
  });
  return { spoken, shown, show, status, buzzes: () => buzzes };
}

it("counts down the full-size copies once the photos are in, announcing it once, and finishes after the last one", () => {
  const { spoken, shown, show, buzzes } = loadOriginalsDriver();
  const counts = { total: 2, finished: 2, failed: 0, blocked: 0, waitingOnLimit: false };
  const target = globalThis as { onbeforeunload?: unknown };
  show({ ...counts, originalsLeft: 2 });
  expect(typeof target.onbeforeunload).toBe("function");
  show({ ...counts, originalsLeft: 1 });
  expect(buzzes()).toBe(0);
  show({ ...counts, originalsLeft: 0 });
  expect(shown).toEqual(["Sending full-size copies (2 left)", "Sending full-size copies (1 left)", "All 2 uploaded"]);
  expect(spoken).toEqual(["Sending full-size copies (2 left)", "All 2 uploaded"]);
  expect(buzzes()).toBe(1);
  expect(target.onbeforeunload).toBeNull();
});

it("keeps counting photos while some are still uploading, whatever originals are left", () => {
  const { shown, show } = loadOriginalsDriver();
  show({ total: 3, finished: 1, failed: 0, blocked: 0, waitingOnLimit: false, originalsLeft: 1 });
  expect(shown).toEqual(["Uploading 2 of 3"]);
});

it("shows the full-size copies after a reload, when no photo was picked, and hides quietly when they are done", () => {
  const { spoken, shown, show, status, buzzes } = loadOriginalsDriver();
  const counts = { total: 0, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false };
  show({ ...counts, originalsLeft: 3 });
  expect(status.hidden).toBe(false);
  show({ ...counts, originalsLeft: 0 });
  expect(status.hidden).toBe(true);
  expect(shown).toEqual(["Sending full-size copies (3 left)"]);
  expect(spoken).toEqual(["Sending full-size copies (3 left)"]);
  expect(buzzes()).toBe(0);
});

it("puts a slow connection and failed photos before the full-size copies", () => {
  const { spoken, show } = loadOriginalsDriver();
  const counts = { total: 2, finished: 1, failed: 0, blocked: 0, waitingOnLimit: false, originalsLeft: 1 };
  show({ ...counts, finished: 2, slow: true });
  show({ ...counts, failed: 1 });
  expect(spoken).toEqual(["Slow connection. Your photos will keep trying.", "1 didn’t upload, tap to retry"]);
});
