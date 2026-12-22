import { expect, it } from "vitest";
import { makeCopy, openClip, soundOptions } from "../src/features/event-page/client/_clip-media";
import { clipLocation, clipTakenAt } from "../src/features/event-page/client/_clip-tags";
import { isFastStart } from "../src/features/event-page/client/_fast-start";

const CLIPS = import.meta.glob<string>("../e2e/clips/*.{mov,mp4,webm}", { query: "?inline", import: "default", eager: true });

async function clipFile(name: string): Promise<Blob> {
  const url = CLIPS[`../e2e/clips/${name}`];
  if (!url) throw new Error(`No clip named ${name}`);
  return (await fetch(url)).blob();
}

async function factsOf(name: string) {
  const { input, facts } = await openClip(await clipFile(name));
  input.dispose();
  return facts;
}

const keepFrame = <T>(frame: T) => frame;

it("reads a turned iPhone video the way it is meant to be seen, with when and where it was filmed", async () => {
  const { input, facts, tags } = await openClip(await clipFile("turned.mov"));
  input.dispose();
  expect(facts).toMatchObject({ width: 1080, height: 1920, codec: "avc", isHdr: false, isMp4: false, isFastStart: false, durationMs: 2000 });
  expect(facts.frameRate).toBeCloseTo(30);
  expect(facts.sound).toMatchObject([{ codec: "aac" }]);
  expect(clipTakenAt(tags, Date.UTC(2027, 0, 1))).toBe(Date.UTC(2026, 5, 1, 10));
  expect(clipLocation(tags)).toEqual({ latitude: -33.8568, longitude: 151.2153 });
});

it("tells HDR, fast, silent, WebM and long videos apart", async () => {
  expect(await factsOf("hlg.mov")).toMatchObject({ codec: "hevc", isHdr: true });
  expect(await factsOf("hevc.mov")).toMatchObject({ codec: "hevc", isHdr: false });
  expect((await factsOf("sixty.mp4")).frameRate).toBeCloseTo(60);
  expect(await factsOf("silent.mp4")).toMatchObject({ sound: [], isMp4: true, isFastStart: true });
  expect(await factsOf("vp9.webm")).toMatchObject({ codec: "vp9", sound: [{ codec: "opus" }] });
  expect((await factsOf("long.mp4")).durationMs).toBe(31_000);
});

it("needs no copy of a small H.264 video whose index comes first", async () => {
  const clip = await openClip(await clipFile("silent.mp4"));
  expect(await makeCopy(clip, keepFrame, () => {})).toBeNull();
});

it("moves the index of a small H.264 video to the front without encoding it again, and drops where it was filmed", async () => {
  const shares: number[] = [];
  const copy = await makeCopy(await openClip(await clipFile("small.mov")), keepFrame, (share) => shares.push(share));
  if (!copy) throw new Error("no copy was made");
  expect(await isFastStart(copy)).toBe(true);
  expect(shares.at(-1)).toBe(1);
  const { input, facts, tags } = await openClip(copy);
  input.dispose();
  expect(facts).toMatchObject({ isMp4: true, codec: "avc", width: 640, height: 360, sound: [{ codec: "aac" }] });
  expect(clipLocation(tags)).toBeNull();
  expect(await copy.text()).not.toContain("151.2153");
});

it("fails, so the original is played, where the browser can't encode or would lose the sound", async () => {
  await expect(makeCopy(await openClip(await clipFile("turned.mov")), keepFrame, () => {})).rejects.toThrow("can’t hold the video");
  await expect(makeCopy(await openClip(await clipFile("vp9.webm")), keepFrame, () => {})).rejects.toThrow("can’t keep the video’s sound");
});

it("keeps only the planned sound track", () => {
  expect(soundOptions({ id: 1 }, { kind: "none" })).toEqual({ discard: true });
  expect(soundOptions({ id: 1 }, { kind: "copy", id: 2 })).toEqual({ discard: true });
  expect(soundOptions({ id: 2 }, { kind: "copy", id: 2 })).toEqual({ codec: "aac" });
  expect(soundOptions({ id: 2 }, { kind: "encode", id: 2, channels: 2, sampleRate: 48_000 })).toMatchObject({ codec: "aac", numberOfChannels: 2, sampleRate: 48_000 });
});

it("fails on a file that isn't a video", async () => {
  await expect(openClip(new Blob(["not a video"]))).rejects.toThrow();
});
