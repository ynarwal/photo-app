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
  expect(spoken).toEqual(["Uploading 1 of 1", "Photo uploaded"]);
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

it("says which photos can't be uploaded, and asks for a tap to retry the rest", () => {
  const said: (string | null)[] = [];
  let retries = 0;
  let tap = () => {};
  const announcer = { hidden: false, get textContent() { return said.at(-1) ?? null; }, set textContent(value: string | null) { said.push(value); } };
  const show = createUploadStatus({
    status: { hidden: true, textContent: "", replaceChildren() {} },
    announcer,
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener: (_, onClick) => (tap = onClick) }),
    retryAll: () => retries++,
  });
  const done = { total: 3, finished: 1, failed: 0, blocked: 0, waitingOnLimit: false };
  show({ ...done, finished: 2, blocked: 1 });
  show({ ...done, blocked: 2 });
  show({ ...done, failed: 2 });
  show({ ...done, failed: 2, waitingOnLimit: true });
  expect(said).toEqual([
    "1 photo can’t be uploaded. Tap it to see why.",
    "2 photos can’t be uploaded. Tap one to see why.",
    "2 didn’t upload, tap to retry",
    "2 photos waiting. You’ve added the most allowed in an hour, so they’ll be sent by themselves later.",
  ]);
  tap();
  expect(retries).toBe(1);
});

it("says what is held by the hourly limit and that it will be sent later, without asking for a retry", () => {
  const said: (string | null)[] = [];
  const announcer = { hidden: false, get textContent() { return said.at(-1) ?? null; }, set textContent(value: string | null) { said.push(value); } };
  const show = createUploadStatus({
    status: { hidden: true, textContent: "", replaceChildren() {} },
    announcer,
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
  });
  const held = { finished: 0, blocked: 0, waitingOnLimit: true };
  show({ ...held, total: 1, failed: 1 });
  show({ ...held, total: 3, failed: 3, videos: 3 });
  show({ ...held, total: 1, failed: 1, videos: 1 });
  show({ ...held, total: 4, failed: 2, finished: 2, videos: 1 });
  expect(said).toEqual([
    "1 photo waiting. You’ve added the most allowed in an hour, so it’ll be sent by itself later.",
    "3 videos waiting. You’ve added the most allowed in an hour, so they’ll be sent by themselves later.",
    "1 video waiting. You’ve added the most allowed in an hour, so it’ll be sent by itself later.",
    "2 photos and videos waiting. You’ve added the most allowed in an hour, so they’ll be sent by themselves later.",
  ]);
  for (const text of said) expect(text).not.toMatch(/retry/i);
});
