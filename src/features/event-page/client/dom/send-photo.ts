import { withinTime } from "../_within-time";
import { asksForWhole, bytesPerSecond, originalOutcome, responseOutcome } from "../_send-photo";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { sendDirect, sendOriginalDirect } from "./send-direct";
import { errorFor, watchedRequest } from "./watched-request";

export type { Saved } from "./photo-details";
export { connectionDropped, permanent, type UploadError } from "./watched-request";

const KNOWN_TIMEOUT_MS = 10_000;

let hasDirectFailed = false;

function directFailed(watch: SendWatch): void {
  hasDirectFailed = true;
  watch.progress(0);
}

// Straight to R2 when that is switched on. After one failure there, this page sends every photo through the Worker.
export async function sendPhoto(token: string, photo: Photo, watch: SendWatch): Promise<Saved> {
  if (!hasDirectFailed) {
    const result = await sendDirect(token, photo, watch);
    if (result.kind === "saved") return result.saved;
    if (result.kind === "failed") directFailed(watch);
  }
  return sendThroughWorker(token, photo, watch);
}

async function sendThroughWorker(token: string, photo: Photo, watch: SendWatch): Promise<Saved> {
  const { prepared, laterHash } = photo;
  const body = photoDetails(photo);
  if (laterHash) {
    body.append("original_hash", laterHash);
    body.append("original_bytes", String(prepared.original.size));
    body.append("type", prepared.original.type);
  } else {
    body.append("original", prepared.original, prepared.originalName);
  }
  body.append("thumb", prepared.thumb, "thumb.jpg");
  body.append("display", prepared.display, "display.jpg");
  const startedAt = Date.now();
  const { status, text } = await watchedRequest({ method: "POST", url: "/e/" + token + "/photos", body, onSent: progressOf(watch) });
  watch.activity();
  if (laterHash && asksForWhole(status, text)) return sendThroughWorker(token, { ...photo, laterHash: null }, watch);
  const outcome = responseOutcome(status, text);
  if (outcome.kind !== "saved") throw errorFor(outcome);
  const sentBytes = (laterHash ? 0 : prepared.original.size) + prepared.thumb.size + prepared.display.size;
  watch.measured(bytesPerSecond(sentBytes, Date.now() - startedAt));
  return JSON.parse(text) as Saved;
}

// The original of a photo whose small copies are already saved. "gone" means the photo was deleted meanwhile.
export async function sendOriginal(token: string, id: string, original: Blob, watch: SendWatch): Promise<"complete" | "gone"> {
  if (!hasDirectFailed) {
    const result = await sendOriginalDirect(token, id, original, watch);
    if (result.kind === "complete" || result.kind === "gone") return result.kind;
    if (result.kind === "failed") directFailed(watch);
  }
  const body = new FormData();
  body.append("original", original, "original");
  const startedAt = Date.now();
  const { status, text } = await watchedRequest({ method: "POST", url: `/e/${token}/photos/${id}/original`, body, onSent: progressOf(watch) });
  watch.activity();
  const outcome = originalOutcome(status, text);
  if (outcome.kind !== "complete" && outcome.kind !== "gone") throw errorFor(outcome);
  if (outcome.kind === "complete") watch.measured(bytesPerSecond(original.size, Date.now() - startedAt));
  return outcome.kind;
}

function progressOf({ activity, progress }: SendWatch): (bytes: number, total: number) => void {
  return (bytes, total) => {
    activity();
    if (total > 0) progress(Math.round((bytes / total) * 100));
  };
}

// Counts toward the host's failed uploads. True once the server has it.
export async function reportFailedUpload(token: string): Promise<boolean> {
  const res = await fetch("/e/" + token + "/upload-failed", { method: "POST", keepalive: true }).catch(() => null);
  return res !== null && res.ok;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Asks the server whether the event already has this file; any failure, or no answer in time, just means "send it".
export async function findKnown(token: string, hash: string, album: string): Promise<Saved | null> {
  return withinTime(askForKnown(token, hash, album), KNOWN_TIMEOUT_MS, "no answer").catch(() => null);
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
