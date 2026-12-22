// Reads a clip through a <video> element, for browsers that can play it but can't decode it any other way.
import { brightness, pickStill, stillTimes } from "../_clip-still";
import type { Still } from "../_clip-lane";
import { displayLongSide, drawCopies } from "../_prepare";
import { withinTime } from "../_within-time";

const EVENT_LIMIT_MS = 10_000;
// A seek can finish before its frame is on the element, most often on iPhones.
const FRAME_WAIT_MS = 250;
// Past the end of any clip. Seeking there makes a browser work out a length the file doesn't give.
const VERY_FAR_SECONDS = 1e7;
const SAMPLE_SIDE = 16;
const PLAIN_COLOUR = "#282828";

export type SeenClip = { durationMs: number; width: number; height: number; still: Still | null };
type Size = { width: number; height: number };

const tools = { createCanvas: () => document.createElement("canvas") };

function happens(video: HTMLVideoElement, name: "loadeddata" | "seeked"): Promise<void> {
  const event = new Promise<void>((resolve, reject) => {
    video.addEventListener(name, () => resolve(), { once: true });
    video.addEventListener("error", () => reject(new Error("The video can’t be played here.")), { once: true });
  });
  return withinTime(event, EVENT_LIMIT_MS, `The video never ${name}.`);
}

async function open(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const loaded = happens(video, "loadeddata");
  video.src = url;
  // An iPhone loads no picture until the video plays, which it allows when muted and inline.
  void video.play().then(() => video.pause(), () => {});
  await loaded;
  video.pause();
  return video;
}

async function seek(video: HTMLVideoElement, seconds: number): Promise<void> {
  const seeked = happens(video, "seeked");
  video.currentTime = seconds;
  await seeked;
}

function draw(source: CanvasImageSource, { width, height }: Size): HTMLCanvasElement {
  const canvas = tools.createCanvas();
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(source, 0, 0, width, height);
  return canvas;
}

function brightnessOf(frame: HTMLCanvasElement): number {
  const pixels = draw(frame, { width: SAMPLE_SIDE, height: SAMPLE_SIDE }).getContext("2d")?.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data;
  return brightness(pixels ?? []);
}

async function takeStill(video: HTMLVideoElement, size: Size, seconds: number): Promise<Still | null> {
  const scale = Math.min(1, displayLongSide(size) / Math.max(size.width, size.height));
  const drawn = { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
  const frameAt = async (time: number) => {
    await seek(video, time);
    await new Promise((resolve) => setTimeout(resolve, FRAME_WAIT_MS));
    return draw(video, drawn);
  };
  const frame = await pickStill(stillTimes(seconds), frameAt, brightnessOf);
  return frame && drawCopies(tools, frame);
}

export async function seeClip(file: File): Promise<SeenClip> {
  const url = URL.createObjectURL(file);
  let video: HTMLVideoElement | null = null;
  try {
    video = await open(url);
    if (!Number.isFinite(video.duration)) await seek(video, VERY_FAR_SECONDS);
    const { duration, videoWidth: width, videoHeight: height } = video;
    const hasPicture = width > 0 && height > 0 && Number.isFinite(duration);
    if (!hasPicture) throw new Error("The file has no video in it.");
    const still = await takeStill(video, { width, height }, duration).catch(() => null);
    return { durationMs: Math.max(1, Math.round(duration * 1000)), width, height, still };
  } finally {
    video?.removeAttribute("src");
    video?.load();
    URL.revokeObjectURL(url);
  }
}

// Stands in for a clip this browser can read but not show, such as an iPhone's HEVC in some browsers.
export function plainStill({ width, height }: Size): Promise<Still> {
  const canvas = tools.createCanvas();
  const scale = Math.min(1, displayLongSide({ width, height }) / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = PLAIN_COLOUR;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  return drawCopies(tools, canvas);
}
