import { createDirectRest } from "../_direct-rest";
import { withinTime } from "../_within-time";
import { responseOutcome } from "../_send-photo";
import { createTurns } from "../_turns";
import { WORKER_MAX_AT_ONCE, type Route } from "../_upload-speed";
import { tellGivenUp } from "./given-up";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { sendDirect, usesDirectStorage } from "./send-direct";
import { errorFor, watchedRequest } from "./watched-request";

export type { Saved } from "./photo-details";
export { connectionDropped, permanent, type UploadError } from "./watched-request";

const KNOWN_TIMEOUT_MS = 10_000;

const directRest = createDirectRest();
const takeWorkerTurn = createTurns(WORKER_MAX_AT_ONCE);

export function uploadRoute(): Route {
  return usesDirectStorage() && !directRest.isResting(Date.now()) ? "direct" : "worker";
}

// Straight to R2 when that is switched on. After a failure there, photos go through the Worker for a while.
export async function sendPhoto(token: string, photo: Photo, watch: SendWatch): Promise<Saved> {
  if (uploadRoute() === "direct") {
    const result = await sendDirect(token, photo, watch);
    if (result.kind === "saved") {
      directRest.worked();
      return result.saved;
    }
    if (result.kind === "failed") {
      directRest.failed(Date.now());
      watch.progress(0);
    }
  }
  return takeWorkerTurn(() => sendThroughWorker(token, photo, watch));
}

async function sendThroughWorker(token: string, photo: Photo, { activity, progress, meter, measured }: SendWatch): Promise<Saved> {
  const { prepared } = photo;
  const body = photoDetails(photo);
  body.append("original", prepared.original, prepared.originalName);
  body.append("thumb", prepared.thumb, "thumb.jpg");
  body.append("display", prepared.display, "display.jpg");
  const wasTold = tellGivenUp(body);
  const speedAt = meter.start(Date.now());
  let sent = 0;
  const onSent = (bytes: number, total: number) => {
    activity();
    meter.add(bytes - sent);
    sent = bytes;
    if (total > 0) progress(Math.round((bytes / total) * 100));
  };
  const { status, text } = await watchedRequest({ method: "POST", url: "/e/" + token + "/photos", body, onSent });
  activity();
  const outcome = responseOutcome(status, text);
  if (outcome.kind !== "saved") throw errorFor(outcome);
  wasTold();
  measured(speedAt(Date.now()));
  return JSON.parse(text) as Saved;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Asks the server whether the event already has this file; any failure, or no answer in time, just means "send it".
export async function findKnown(token: string, original: Blob, album: string): Promise<Saved | null> {
  try {
    const hash = await sha256Hex(original);
    return await withinTime(askForKnown(token, hash, album), KNOWN_TIMEOUT_MS, "no answer");
  } catch {
    return null;
  }
}

async function askForKnown(token: string, hash: string, album: string): Promise<Saved | null> {
  const res = await fetch("/e/" + token + "/photos/known", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hash, album }),
  });
  if (!res.ok) return null;
  const found = (await res.json()) as Saved & { known: boolean };
  return found.known ? found : null;
}
