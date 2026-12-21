import { describe, expect, it } from "vitest";
import { afterAnswer, nextToPrepare, nextToSend, originalsLeft, preparedAhead, type Phase } from "../src/features/event-page/client/_upload-queue";

type Item = { name: string; state: string; phase: Phase; ready: boolean };
const item = (name: string, phase: Phase, state = "waiting", ready = true): Item => ({ name, state, phase, ready });
const isReady = (i: Item) => i.ready;

describe("nextToSend", () => {
  it("sends every photo's small copies before any original", () => {
    const items = [item("a", "original"), item("b", "small copies"), item("c", "original"), item("d", "small copies")];
    expect(nextToSend(items, isReady)?.name).toBe("b");
    expect(nextToSend(items.filter((i) => i.name !== "b"), isReady)?.name).toBe("d");
  });

  it("holds originals back while any photo still has small copies to send, even one not ready yet", () => {
    for (const state of ["saving", "waiting", "uploading", "retrying"]) {
      const items = [item("a", "original"), item("b", "small copies", state, false)];
      expect(nextToSend(items, isReady)).toBeUndefined();
    }
  });

  it("sends originals once the only small copies left have failed", () => {
    const items = [item("a", "small copies", "failed"), item("b", "original", "uploading"), item("c", "original")];
    expect(nextToSend(items, isReady)?.name).toBe("c");
  });

  it("skips photos that are not ready or not waiting", () => {
    const items = [item("a", "small copies", "waiting", false), item("b", "small copies"), item("c", "original", "failed")];
    expect(nextToSend(items, isReady)?.name).toBe("b");
    expect(nextToSend([item("c", "original", "failed"), item("d", "original", "retrying")], isReady)).toBeUndefined();
  });
});

describe("preparing copies", () => {
  const isPrepared = (i: Item) => i.ready;

  it("prepares photos that still send small copies before those waiting only on their original", () => {
    const items = [item("a", "original", "waiting", false), item("b", "small copies", "saving", false)];
    expect(nextToPrepare(items, isPrepared)?.name).toBe("b");
    expect(nextToPrepare([items[0]!], isPrepared)?.name).toBe("a");
  });

  it("counts only small copies against the photos prepared ahead", () => {
    const items = [item("a", "original"), item("b", "original"), item("c", "small copies"), item("d", "small copies", "uploading")];
    expect(preparedAhead(items, isPrepared)).toBe(1);
  });
});

describe("the photo's record", () => {
  it("is kept after the small copies are saved, until the original has arrived", () => {
    expect(afterAnswer({ kind: "saved", awaitingOriginal: true })).toBe("send original");
    expect(afterAnswer({ kind: "complete" })).toBe("forget");
  });

  it("is forgotten when the photo was saved whole, or deleted before its original arrived", () => {
    expect(afterAnswer({ kind: "saved", awaitingOriginal: false })).toBe("forget");
    expect(afterAnswer({ kind: "gone" })).toBe("forget");
  });
});

it("counts the originals still on their way, leaving out parked ones and small copies", () => {
  const items = [item("a", "original"), item("b", "original", "uploading"), item("c", "original", "failed"), item("d", "small copies")];
  expect(originalsLeft(items)).toBe(2);
});
