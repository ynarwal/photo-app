import { expect, it } from "vitest";
import { createWakeLock } from "../src/features/event-page/client/_wake-lock";

function setup() {
  const calls = { requested: 0, released: 0 };
  const nav = {
    wakeLock: {
      request: async () => {
        calls.requested++;
        return { release: async () => void calls.released++ };
      },
    },
  };
  let listener = () => {};
  const doc = {
    visibilityState: "visible",
    addEventListener: (_type: "visibilitychange", fn: () => void) => void (listener = fn),
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { calls, nav, doc, tick, fireVisibility: () => listener() };
}

it("requests the lock while uploads run and releases it when the queue empties", async () => {
  const { calls, nav, doc, tick } = setup();
  const hold = createWakeLock(nav, doc);
  hold(true);
  hold(true);
  await tick();
  expect(calls).toEqual({ requested: 1, released: 0 });
  hold(false);
  await tick();
  expect(calls).toEqual({ requested: 1, released: 1 });
});

it("releases when the page is hidden and takes the lock again when it is visible", async () => {
  const { calls, nav, doc, tick, fireVisibility } = setup();
  const hold = createWakeLock(nav, doc);
  hold(true);
  await tick();
  doc.visibilityState = "hidden";
  fireVisibility();
  await tick();
  expect(calls).toEqual({ requested: 1, released: 1 });
  doc.visibilityState = "visible";
  fireVisibility();
  await tick();
  expect(calls).toEqual({ requested: 2, released: 1 });
});

it("does nothing without wake lock support or when the request is refused", async () => {
  const { doc, tick } = setup();
  createWakeLock({}, doc)(true);
  const refusing = { wakeLock: { request: async () => { throw new Error("denied"); } } };
  createWakeLock(refusing, doc)(true);
  await tick();
});
