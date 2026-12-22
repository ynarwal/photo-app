import { expect, it } from "vitest";
import { copyBitrate, copySize, planCopy, planSound, type ClipFacts, type SoundTrack } from "../src/features/event-page/client/_clip-copy";

const AAC: SoundTrack = { id: 2, codec: "aac", canDecode: true, channels: 2, sampleRate: 44_100 };
const OPUS: SoundTrack = { id: 3, codec: "opus", canDecode: true, channels: 6, sampleRate: 16_000 };
const SPATIAL: SoundTrack = { id: 4, codec: null, canDecode: false, channels: 4, sampleRate: 48_000 };
const PHONE_CLIP: ClipFacts = {
  bytes: 60_000_000,
  isMp4: false,
  isFastStart: false,
  durationMs: 20_000,
  width: 1080,
  height: 1920,
  codec: "hevc",
  codecDetail: "hvc1.1.6.L120",
  isHdr: false,
  frameRate: 29.97,
  bitrate: 20_000_000,
  sound: [AAC],
};
const SMALL_H264: ClipFacts = { ...PHONE_CLIP, bytes: 4_000_000, isMp4: true, isFastStart: true, width: 720, height: 1280, codec: "avc", codecDetail: "avc1.64001f", bitrate: 1_600_000 };

it("shrinks the short side to 720 whichever way up, keeps the shape and never makes a video bigger", () => {
  expect(copySize({ width: 1920, height: 1080 })).toEqual({ width: 1280, height: 720 });
  expect(copySize({ width: 2160, height: 3840 })).toEqual({ width: 720, height: 1280 });
  expect(copySize({ width: 640, height: 360 })).toEqual({ width: 640, height: 360 });
});

it("uses even sides, which H.264 needs", () => {
  expect(copySize({ width: 1125, height: 2436 })).toEqual({ width: 720, height: 1558 });
  expect(copySize({ width: 405, height: 719 })).toEqual({ width: 404, height: 718 });
  expect(copySize({ width: 1, height: 1 })).toEqual({ width: 2, height: 2 });
});

it("keeps 30 seconds with sound under 10 MB at the highest bitrate", () => {
  const bitrate = copyBitrate({ width: 1280, height: 720 }, { codec: "hevc", bitrate: 50_000_000 });
  expect(bitrate).toBe(2_500_000);
  expect(((bitrate + 128_000) * 30) / 8).toBeLessThan(10_000_000);
});

it("spends fewer bits on a smaller picture, and none that the original didn't have", () => {
  expect(copyBitrate({ width: 640, height: 360 }, { codec: "hevc", bitrate: 50_000_000 })).toBe(883_883);
  expect(copyBitrate({ width: 1280, height: 720 }, { codec: "avc", bitrate: 1_000_000 })).toBe(1_000_000);
  expect(copyBitrate({ width: 1280, height: 720 }, { codec: "hevc", bitrate: 1_000_000 })).toBe(1_500_000);
  expect(copyBitrate({ width: 1280, height: 720 }, { codec: "avc", bitrate: 1000 })).toBe(300_000);
});

it("re-encodes a phone's video, and slows down only one that is clearly over 30 frames a second", () => {
  expect(planCopy(PHONE_CLIP, true)).toEqual({ kind: "encode", sound: { kind: "copy", id: 2 }, video: { width: 720, height: 1280, bitrate: 2_500_000, frameRate: null, isHdr: false } });
  expect(planCopy({ ...PHONE_CLIP, frameRate: 30.02 }, true)).toMatchObject({ video: { frameRate: null } });
  expect(planCopy({ ...PHONE_CLIP, frameRate: 59.94 }, true)).toMatchObject({ video: { frameRate: 30 } });
  expect(planCopy({ ...PHONE_CLIP, isHdr: true }, true)).toMatchObject({ video: { isHdr: true } });
});

it("leaves a small H.264 video as it is, and only moves its index to the front when it has to", () => {
  expect(planCopy(SMALL_H264, false)).toEqual({ kind: "original" });
  expect(planCopy({ ...SMALL_H264, isFastStart: false }, false)).toEqual({ kind: "repack", sound: { kind: "copy", id: 2 } });
  expect(planCopy({ ...SMALL_H264, isMp4: false }, false)).toEqual({ kind: "repack", sound: { kind: "copy", id: 2 } });
  expect(planCopy({ ...SMALL_H264, sound: [] }, false)).toEqual({ kind: "original" });
});

it("re-encodes an H.264 video that is too big, too fast, HDR, or in a kind of H.264 few phones play", () => {
  const reasons: Partial<ClipFacts>[] = [{ bytes: 10_000_001 }, { width: 1080, height: 1920 }, { frameRate: 60 }, { isHdr: true }, { codecDetail: "avc1.6e0028" }, { codecDetail: null }, { sound: [OPUS] }];
  for (const reason of reasons) expect(planCopy({ ...SMALL_H264, ...reason }, true).kind, JSON.stringify(reason)).toBe("encode");
});

it("copies AAC sound, even when the iPhone's spatial track comes first", () => {
  expect(planSound([AAC], false)).toEqual({ kind: "copy", id: 2 });
  expect(planSound([SPATIAL, AAC], false)).toEqual({ kind: "copy", id: 2 });
  expect(planSound([], false)).toEqual({ kind: "none" });
});

it("turns other sound into stereo AAC at a rate every encoder takes", () => {
  expect(planSound([OPUS], true)).toEqual({ kind: "encode", id: 3, channels: 2, sampleRate: 48_000 });
  expect(planSound([{ ...OPUS, channels: 1, sampleRate: 44_100 }], true)).toEqual({ kind: "encode", id: 3, channels: 1, sampleRate: 44_100 });
});

it("makes no copy rather than a silent one when the sound can't be kept", () => {
  expect(planSound([OPUS], false)).toBeNull();
  expect(planSound([SPATIAL], true)).toBeNull();
  expect(planCopy({ ...PHONE_CLIP, sound: [OPUS] }, false)).toEqual({ kind: "impossible" });
});
