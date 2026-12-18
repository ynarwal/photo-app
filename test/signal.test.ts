import { describe, expect, it } from "vitest";
import { startsAgain, waitingForSignal } from "../src/features/event-page/client/_signal";

describe("startsAgain", () => {
  it("starts a photo again when it gave up without the server turning it down", () => {
    expect(startsAgain({ state: "failed" })).toBe(true);
    expect(startsAgain({ state: "failed", refused: false, limited: false })).toBe(true);
  });

  it("leaves alone a photo the server refused and one waiting on a limit", () => {
    expect(startsAgain({ state: "failed", refused: true })).toBe(false);
    expect(startsAgain({ state: "failed", limited: true })).toBe(false);
  });

  it("leaves alone a photo that is still on its way", () => {
    for (const state of ["saving", "waiting", "uploading", "retrying"]) expect(startsAgain({ state }), state).toBe(false);
  });
});

describe("waitingForSignal", () => {
  it("counts every photo that will upload by itself while the phone is offline", () => {
    expect(waitingForSignal({ isOnline: false, isConnectionLost: false, pending: 3, restartable: 2 })).toBe(5);
  });

  it("counts the photos on their way when the phone says it is online but nothing gets through", () => {
    expect(waitingForSignal({ isOnline: true, isConnectionLost: true, pending: 3, restartable: 2 })).toBe(3);
  });

  it("counts none once photos that gave up need a tap, or while uploads get through", () => {
    expect(waitingForSignal({ isOnline: true, isConnectionLost: true, pending: 0, restartable: 2 })).toBe(0);
    expect(waitingForSignal({ isOnline: true, isConnectionLost: false, pending: 3, restartable: 0 })).toBe(0);
  });
});
