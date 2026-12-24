import { expect, it } from "vitest";
import { isPreparing, newClip, nextClipSteps, type ClipWork, type LaneState } from "../src/features/event-page/client/_clip-lane";
import { NOT_READY, createReadyPhotos } from "../src/features/event-page/client/_ready-photos";
import { tileLook } from "../src/features/event-page/client/_tile-state";

const IDLE: LaneState = { isChecking: false, isCopying: false, isSending: false, canPrepare: true, isOnline: true };
const still = { thumb: new Blob(["t"]), display: new Blob(["d"]) };
const checked = { durationMs: 2000, width: 720, height: 1280, still, details: { takenAt: null, location: null } };
const clip = (name: string, work: Partial<ClipWork> = {}, state = "waiting") => ({ name, state, clip: { ...newClip(), ...work } });
const photo = { name: "photo", state: "waiting", clip: null };
const names = (steps: ReturnType<typeof nextClipSteps<{ name: string; state: string; clip: ClipWork | null }>>) => [steps.check?.name, steps.copy?.name, steps.send?.name];

const NEW = {};
const CHECKED = { checked };
const READY = { checked, isCopyDone: true };

it("checks, copies and sends side by side, one video in each step, and leaves photos alone", () => {
  const unsent = [photo, clip("ready", READY), clip("checked", CHECKED), clip("new", NEW), clip("newer", NEW)];
  expect(names(nextClipSteps(unsent, IDLE))).toEqual(["new", "checked", "ready"]);
  expect(names(nextClipSteps(unsent, { ...IDLE, isChecking: true, isCopying: true, isSending: true }))).toEqual([undefined, undefined, undefined]);
  expect(names(nextClipSteps([photo], IDLE))).toEqual([undefined, undefined, undefined]);
});

it("skips videos that are busy, failed or waiting to be tried again", () => {
  const unsent = ["preparing", "uploading", "failed", "retrying"].map((state) => clip(state, READY, state));
  expect(names(nextClipSteps(unsent, IDLE))).toEqual([undefined, undefined, undefined]);
});

it("holds sending while offline, and preparing until its script has arrived", () => {
  const unsent = [clip("ready", READY), clip("checked", CHECKED), clip("new", NEW)];
  expect(names(nextClipSteps(unsent, { ...IDLE, isOnline: false }))).toEqual(["new", "checked", undefined]);
  expect(names(nextClipSteps(unsent, { ...IDLE, isOnline: false, canPrepare: false }))).toEqual([undefined, undefined, undefined]);
});

it("makes no more copies once two are waiting to be sent", () => {
  const unsent = [clip("a", READY), clip("b", READY), clip("c", CHECKED)];
  expect(names(nextClipSteps(unsent, { ...IDLE, isSending: true }))).toEqual([undefined, undefined, undefined]);
});

it("shows a video being got ready differently from one on its way", () => {
  expect(isPreparing(clip("new", NEW))).toBe(true);
  expect(isPreparing(clip("ready", READY))).toBe(false);
  expect(isPreparing(clip("failed", NEW, "failed"))).toBe(false);
  expect(isPreparing(photo)).toBe(false);
  expect(tileLook({ state: "preparing", clip: newClip() })).toEqual({ state: "preparing", label: "Getting ready" });
  expect(tileLook({ state: "uploading", clip: { ...newClip(), ...READY } })).toEqual({ state: "uploading", label: "Uploading" });
  expect(tileLook({ state: "waiting", clip: null })).toEqual({ state: "uploading", label: "Uploading" });
  expect(tileLook({ state: "retrying", clip: newClip() })).toEqual({ state: "retrying", label: "Uploading" });
  expect(tileLook({ state: "failed", clip: null })).toEqual({ state: "failed", label: "Didn’t upload" });
  expect(tileLook({ state: "sent", clip: null })).toEqual({ state: "sent", label: "Uploaded" });
});

it("never prepares a video as if it were a photo, so it can't hold photos up", async () => {
  const unsent = [{ ...NOT_READY, name: "video", state: "waiting", clip: newClip() }, { ...NOT_READY, name: "photo", state: "waiting", clip: null }];
  const made: string[] = [];
  const isDone = new Promise<void>((onChange) => {
    createReadyPhotos({
      unsent,
      makeCopies: async (item) => {
        made.push(item.name);
        return { original: new Blob(["o"]), originalName: "o.jpg", thumb: still.thumb, display: still.display, width: 1, height: 1 };
      },
      findKnown: async () => null,
      onPrepared: () => {},
      onUnreadable: () => {},
      isOnline: () => true,
      onChange,
    })();
  });
  await isDone;
  expect(made).toEqual(["photo"]);
});
