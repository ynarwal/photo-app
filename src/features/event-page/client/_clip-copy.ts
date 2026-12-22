// How to make the smaller copy of a video that the event plays: which size, how many bits, and what happens to the sound.

const SHORT_SIDE_MAX = 720;
const FRAME_RATE_MAX = 30;
// A phone's 30 frames a second often measures a little over.
const FRAME_RATE_SLACK = 1.5;
const BITRATE_MAX = 2_500_000;
const BITRATE_MIN = 300_000;
const FULL_SIZE_PIXELS = 1280 * 720;
const COPY_TARGET_BYTES = 10_000_000;
// H.264 needs more bits than the newer formats for the same picture.
const EXTRA_BITS_FOR_H264 = 1.5;
const AAC_SAMPLE_RATES = [44_100, 48_000];
const DEFAULT_SAMPLE_RATE = 48_000;
// Baseline, main, extended and high. The rest store more than 8 bits a colour, which most phones can't play.
const EVERYDAY_H264 = /^avc[13]\.(?:42|4d|58|64)/i;

export const COPY_MAX_BYTES = 20 * 1024 * 1024;

export type SoundTrack = { id: number; codec: string | null; canDecode: boolean; channels: number; sampleRate: number };
export type ClipFacts = {
  bytes: number;
  isMp4: boolean;
  isFastStart: boolean;
  durationMs: number;
  width: number;
  height: number;
  codec: string | null;
  codecDetail: string | null;
  isHdr: boolean;
  frameRate: number;
  bitrate: number;
  sound: SoundTrack[];
};

export type SoundPlan = { kind: "none" } | { kind: "copy"; id: number } | { kind: "encode"; id: number; channels: number; sampleRate: number };
export type Encoding = { width: number; height: number; bitrate: number; frameRate: number | null; isHdr: boolean };
// "original" needs no copy: it already plays everywhere. "impossible" would lose the sound, so the original is played instead.
export type CopyPlan = { kind: "original" } | { kind: "impossible" } | { kind: "repack"; sound: SoundPlan } | { kind: "encode"; sound: SoundPlan; video: Encoding };

function even(pixels: number): number {
  return Math.max(2, Math.floor(pixels / 2) * 2);
}

export function copySize({ width, height }: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, SHORT_SIDE_MAX / Math.min(width, height));
  return { width: even(Math.round(width * scale)), height: even(Math.round(height * scale)) };
}

export function copyBitrate(size: { width: number; height: number }, source: { codec: string | null; bitrate: number }): number {
  const share = Math.min(1, (size.width * size.height) / FULL_SIZE_PIXELS);
  const sourceBits = source.codec === "avc" ? source.bitrate : source.bitrate * EXTRA_BITS_FOR_H264;
  return Math.round(Math.max(BITRATE_MIN, Math.min(BITRATE_MAX * share ** 0.75, sourceBits)));
}

// Null when the video has sound this phone can't put in the copy. Some iPhones add a second track no browser reads, so AAC comes first.
export function planSound(tracks: SoundTrack[], canEncodeAac: boolean): SoundPlan | null {
  if (tracks.length === 0) return { kind: "none" };
  const ready = tracks.find((track) => track.codec === "aac");
  if (ready) return { kind: "copy", id: ready.id };
  const readable = tracks.find((track) => track.canDecode);
  if (!readable || !canEncodeAac) return null;
  const sampleRate = AAC_SAMPLE_RATES.includes(readable.sampleRate) ? readable.sampleRate : DEFAULT_SAMPLE_RATE;
  return { kind: "encode", id: readable.id, channels: Math.min(2, readable.channels), sampleRate };
}

export function planCopy(clip: ClipFacts, canEncodeAac: boolean): CopyPlan {
  const sound = planSound(clip.sound, canEncodeAac);
  if (!sound) return { kind: "impossible" };
  const isTooFast = clip.frameRate > FRAME_RATE_MAX + FRAME_RATE_SLACK;
  const isSmall = Math.min(clip.width, clip.height) <= SHORT_SIDE_MAX && clip.bytes <= COPY_TARGET_BYTES && !isTooFast;
  const playsEverywhere = EVERYDAY_H264.test(clip.codecDetail ?? "") && !clip.isHdr && sound.kind !== "encode";
  if (isSmall && playsEverywhere) return clip.isMp4 && clip.isFastStart ? { kind: "original" } : { kind: "repack", sound };
  const size = copySize(clip);
  return { kind: "encode", sound, video: { ...size, bitrate: copyBitrate(size, clip), frameRate: isTooFast ? FRAME_RATE_MAX : null, isHdr: clip.isHdr } };
}
