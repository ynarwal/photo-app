// Module worker that checks a picked video, takes its still and makes its smaller copy. dom/clip-jobs.ts is the other side.
import { CanvasSink, type InputVideoTrack } from "mediabunny";
import { makeCopy, openClip, type FlattenFrame } from "./_clip-media";
import { brightness, pickStillInTime, stillTimes } from "./_clip-still";
import { clipLocation, clipTakenAt } from "./_clip-tags";
import { displayLongSide, drawCopies } from "./_prepare";
import { workerCanvas } from "./dom/worker-canvas";
import type { CheckedClip, Still } from "./_clip-lane";
import type { ClipReply, ClipRequest } from "./dom/clip-jobs";

const SAMPLE_SIDE = 16;

function answer(reply: ClipReply): void {
  self.postMessage(reply);
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can’t draw off the page.");
  return context;
}

function brightnessOf(frame: OffscreenCanvas): number {
  const sample = context2d(new OffscreenCanvas(SAMPLE_SIDE, SAMPLE_SIDE));
  sample.drawImage(frame, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
  return brightness(sample.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data);
}

// Null when this browser can read the video's details but not its pictures.
async function takeStill(video: InputVideoTrack, size: { width: number; height: number }, durationMs: number): Promise<Still | null> {
  if (!(await video.canDecode())) return null;
  const scale = Math.min(1, displayLongSide(size) / Math.max(size.width, size.height));
  const sink = new CanvasSink(video, { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)), fit: "fill" });
  const start = await video.getFirstTimestamp();
  const frameAt = async (seconds: number) => {
    const canvas = (await sink.getCanvas(start + seconds))?.canvas;
    return canvas instanceof OffscreenCanvas ? canvas : null;
  };
  const frame = await pickStillInTime(stillTimes(durationMs / 1000), frameAt, brightnessOf);
  return frame && drawCopies({ createCanvas: workerCanvas }, workerCanvas(frame));
}

async function check(file: File, sharesLocation: boolean): Promise<CheckedClip> {
  const { input, video, facts, tags } = await openClip(file);
  try {
    const { durationMs, width, height } = facts;
    const still = await takeStill(video, facts, durationMs).catch(() => null);
    return { durationMs, width, height, still, details: { takenAt: clipTakenAt(tags, Date.now()), location: sharesLocation ? clipLocation(tags) : null } };
  } finally {
    input.dispose();
  }
}

// One canvas for every frame: the encoder takes each frame before the next is drawn.
function createFlatten(): FlattenFrame {
  let context: OffscreenCanvasRenderingContext2D | null = null;
  return (frame) => {
    context ??= context2d(new OffscreenCanvas(frame.displayWidth, frame.displayHeight));
    frame.draw(context, 0, 0);
    return context.canvas;
  };
}

async function copy(file: File): Promise<Blob | null> {
  const clip = await openClip(file);
  try {
    return await makeCopy(clip, createFlatten(), (share) => answer({ kind: "progress", share }));
  } finally {
    clip.input.dispose();
  }
}

self.addEventListener("message", async (event: MessageEvent<ClipRequest>) => {
  const request = event.data;
  try {
    if (request.job === "check") answer({ kind: "checked", clip: await check(request.file, request.sharesLocation) });
    else answer({ kind: "copied", copy: await copy(request.file) });
  } catch (error) {
    answer({ kind: "failed", message: error instanceof Error ? error.message : "failed" });
  }
});
