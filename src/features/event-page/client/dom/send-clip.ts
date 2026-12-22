import type { ClipType } from "../_clip-file";
import type { ClipWork, ShownClip } from "../_clip-lane";
import { allParts, ClipGone, isStored, mayStartAgain, parseStarted, partOutcome, partsAtOnce, sendParts, type ClipSizes, type Part, type StartedClip } from "../_clip-parts";
import { parseSaved, sentPercent } from "../_direct-upload";
import { responseOutcome } from "../_send-photo";
import type { SpeedMeter } from "../_upload-speed";
import { photoDetails, type Saved } from "./photo-details";
import { errorFor, permanent, watchedRequest } from "./watched-request";

export type ReadyClip = { file: File; type: ClipType; album: string; checked: ShownClip; work: ClipWork };
export type ClipWatch = {
  activity(): void;
  progress(pct: number): void;
  partStored(): void;
  meter: SpeedMeter;
  photosSending(): number;
};

async function start(token: string, { file, type, album, checked, work }: ReadyClip, sizes: ClipSizes, activity: () => void): Promise<StartedClip> {
  const form = photoDetails({ prepared: checked, album, details: checked.details });
  form.append("type", type);
  form.append("original_bytes", String(file.size));
  form.append("clip_bytes", String(work.copy?.size ?? 0));
  form.append("duration_ms", String(checked.durationMs));
  form.append("thumb", checked.still.thumb, "thumb.jpg");
  form.append("display", checked.still.display, "display.jpg");
  const { status, text } = await watchedRequest({ method: "POST", url: `/e/${token}/clips`, body: form, onSent: activity });
  const outcome = responseOutcome(status, text);
  if (outcome.kind !== "saved") throw errorFor(outcome);
  return parseStarted(text, sizes);
}

async function finish(token: string, { id, etags }: StartedClip, activity: () => void): Promise<Saved> {
  const body = new Blob([JSON.stringify(etags)], { type: "application/json" });
  const { status, text } = await watchedRequest({ method: "POST", url: `/e/${token}/clips/${id}`, body, onSent: activity });
  const isIncomplete = status === 404 || status === 400;
  if (isIncomplete) throw new ClipGone();
  const outcome = responseOutcome(status, text);
  if (outcome.kind !== "saved") throw errorFor(outcome);
  return parseSaved(text);
}

// Picks up where the last try stopped: `work.upload` keeps the parts the server already has.
export async function sendClip(token: string, clip: ReadyClip, { activity, progress, partStored, meter, photosSending }: ClipWatch): Promise<Saved> {
  const { file, work } = clip;
  const sizes = { original: file.size, clip: work.copy?.size ?? 0 };
  const upload = (work.upload ??= await start(token, clip, sizes, activity));
  const parts = allParts(upload, sizes);
  const sent = parts.map((part) => (isStored(upload, part) ? part.end - part.start : 0));
  const clock = { lastMoveAt: Date.now() };
  const stop = new AbortController();
  // What trying again won't change. It stops the other parts, whose own errors then don't matter.
  let lastWord: unknown = null;

  async function sendPart(part: Part): Promise<void> {
    const i = parts.indexOf(part);
    const source = part.file === "clip" && work.copy ? work.copy : file;
    let counted = 0;
    sent[i] = 0;
    const onSent = (bytes: number) => {
      meter.add(bytes - counted);
      counted = bytes;
      sent[i] = bytes;
      activity();
      progress(sentPercent(sent, sizes.original + sizes.clip));
    };
    clock.lastMoveAt = Date.now();
    const { status, text } = await watchedRequest({ method: "PUT", url: `/e/${token}/clips/${upload.id}/${part.file}/${part.number}`, body: source.slice(part.start, part.end), onSent, signal: stop.signal, clock });
    const outcome = partOutcome(status, text);
    if (outcome.kind === "temporary") throw errorFor(outcome);
    if (outcome.kind !== "stored") {
      lastWord = outcome.kind === "gone" ? new ClipGone() : errorFor(outcome);
      stop.abort();
      throw lastWord;
    }
    upload.etags[part.file][part.number - 1] = outcome.etag;
    partStored();
  }

  try {
    await sendParts({
      parts: parts.filter((part) => !isStored(upload, part)),
      send: sendPart,
      atOnce: () => partsAtOnce(photosSending()),
      canRetry: () => navigator.onLine && !stop.signal.aborted,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    return await finish(token, upload, activity);
  } catch (error) {
    const cause = lastWord ?? error;
    if (!(cause instanceof ClipGone)) throw cause;
    work.upload = null;
    work.timesLost++;
    if (!mayStartAgain(work.timesLost)) throw permanent("The video couldn’t be finished. Try again on a faster connection.");
    throw new Error("The server lost part of the video.");
  }
}
