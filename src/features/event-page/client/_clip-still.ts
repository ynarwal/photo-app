// Which frame of a video stands for it in the grid.
import { withinTime } from "./_within-time";

const DARK_BELOW = 24;
const SOON_SECONDS = 1;
const STILL_LIMIT_MS = 4000;

// A little way in first, then further on, then the very start, for a video that opens on black.
export function stillTimes(durationSeconds: number): number[] {
  const soon = Math.min(SOON_SECONDS, durationSeconds / 4);
  return [soon, durationSeconds / 2, (durationSeconds * 3) / 4, 0];
}

// The average brightness of RGBA pixels, from 0 to 255.
export function brightness(pixels: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) sum += (pixels[i] ?? 0) * 0.2126 + (pixels[i + 1] ?? 0) * 0.7152 + (pixels[i + 2] ?? 0) * 0.0722;
  return pixels.length === 0 ? 0 : sum / (pixels.length / 4);
}

// The first frame that isn't dark, or the brightest when all are. A time whose frame can't be read is skipped.
export async function pickStill<Frame>(times: number[], frameAt: (seconds: number) => Promise<Frame | null>, brightnessOf: (frame: Frame) => number): Promise<Frame | null> {
  let best: { frame: Frame; light: number } | null = null;
  for (const time of times) {
    const frame = await frameAt(time).catch(() => null);
    if (frame === null) continue;
    const light = brightnessOf(frame);
    if (light >= DARK_BELOW) return frame;
    if (!best || light > best.light) best = { frame, light };
  }
  return best?.frame ?? null;
}

// Null when no frame comes in time: some phones say they can decode a video, then never give a picture.
export function pickStillInTime<Frame>(...search: Parameters<typeof pickStill<Frame>>): Promise<Frame | null> {
  return withinTime(pickStill(...search), STILL_LIMIT_MS, "No picture came from the video in time.").catch(() => null);
}
