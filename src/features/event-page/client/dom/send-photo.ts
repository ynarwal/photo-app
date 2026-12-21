import { parseSaved } from "../_direct-upload";
import { readPhotoDetails } from "../_exif";
import { isHeic, type Prepared } from "../_prepare";
import { asksForWholePhoto, bytesPerSecond, originalOutcome, responseOutcome, type OriginalOutcome } from "../_send-photo";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { sendDirect, sendOriginalDirect } from "./send-direct";
import { connectionDropped, errorFor, permanent, watchedRequest } from "./watched-request";

export type { Saved } from "./photo-details";
export type { UploadError } from "./watched-request";

let hasDirectFailed = false;

type Picked = { file: File; album: string; sharesLocation: boolean; prepared: Prepared | null; prepareFailure: "unreadable" | "no converter" | null };
type Sending = { maxBytes: number; splits: boolean; watch: SendWatch };

// Adds a picked photo to the event, or finds it there already. With `splits`, the original may be left to send later:
// the answer then says it is awaited. Throws an UploadError that says whether trying again could help.
export async function addPhoto(token: string, { file, album, sharesLocation, prepared, prepareFailure }: Picked, { maxBytes, splits, watch }: Sending): Promise<Saved> {
  const cantOpen = "This browser can’t open " + file.name + ". Try again from your phone’s camera roll.";
  const isOtherFile = file.type !== "" && !file.type.startsWith("image/");
  if (isOtherFile) throw permanent(file.name + " isn’t a photo, so it can’t be shared.", true);
  if (file.type === "" && !isHeic(file)) throw permanent(cantOpen, true);
  if (file.size > maxBytes) throw permanent(file.name + " is over 25 MB, which is too big to share.", true);
  if (!prepared) throw prepareFailure === "no converter" ? connectionDropped() : permanent(cantOpen, true);
  const hash = await hashOf(prepared.original);
  const known = await findKnown(token, hash, album);
  if (known) return known;
  const photo = { prepared, album, details: await readPhotoDetails(file, sharesLocation) };
  return sendPhoto(token, photo, watch, splits ? hash : null);
}

// Straight to R2 when that is switched on. After one failure there, this page sends every photo through the Worker.
// With `originalHash`, only the small copies go when the server agrees, and the reply says the original is awaited.
async function sendPhoto(token: string, photo: Photo, watch: SendWatch, originalHash: string | null): Promise<Saved> {
  if (!hasDirectFailed) {
    const result = await sendDirect(token, photo, watch, originalHash);
    if (result.kind === "saved") return result.saved;
    if (result.kind === "failed") {
      hasDirectFailed = true;
      watch.progress(0);
    }
  }
  return sendThroughWorker(token, photo, watch, originalHash);
}

async function sendThroughWorker(token: string, photo: Photo, watch: SendWatch, originalHash: string | null): Promise<Saved> {
  const { activity, progress, measured } = watch;
  const { prepared } = photo;
  const body = photoDetails(photo);
  if (originalHash === null) {
    body.append("original", prepared.original, prepared.originalName);
  } else {
    body.append("type", prepared.original.type);
    body.append("original_bytes", String(prepared.original.size));
    body.append("original_hash", originalHash);
  }
  body.append("thumb", prepared.thumb, "thumb.jpg");
  body.append("display", prepared.display, "display.jpg");
  const startedAt = Date.now();
  const onSent = (bytes: number, total: number) => {
    activity();
    if (total > 0) progress(Math.round((bytes / total) * 100));
  };
  const { status, text } = await watchedRequest({ method: "POST", url: "/e/" + token + "/photos", body, onSent });
  activity();
  if (originalHash !== null && asksForWholePhoto(status, text)) return sendThroughWorker(token, photo, watch, null);
  const outcome = responseOutcome(status, text);
  if (outcome.kind !== "saved") throw errorFor(outcome);
  const sentBytes = (originalHash === null ? prepared.original.size : 0) + prepared.thumb.size + prepared.display.size;
  measured(bytesPerSecond(sentBytes, Date.now() - startedAt));
  return parseSaved(text);
}

// The original of a photo already in the event. Resolves with what the server said, and rejects when the connection drops.
export async function sendOriginal(token: string, photoId: string, prepared: Prepared, watch: SendWatch): Promise<OriginalOutcome> {
  if (!hasDirectFailed) {
    const result = await sendOriginalDirect(token, photoId, prepared.original, watch);
    if (result.kind === "answered") return result.outcome;
    if (result.kind === "failed") hasDirectFailed = true;
  }
  const body = new FormData();
  body.append("original", prepared.original, prepared.originalName);
  const startedAt = Date.now();
  const { status, text } = await watchedRequest({ method: "POST", url: `/e/${token}/photos/${photoId}/original`, body, onSent: watch.activity });
  watch.activity();
  const outcome = originalOutcome(status, text);
  if (outcome.kind === "complete") watch.measured(bytesPerSecond(prepared.original.size, Date.now() - startedAt));
  return outcome;
}

// Null when the browser can't read the file, which then goes the old way, original and all.
async function hashOf(blob: Blob): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

// Asks the server whether the event already has this file; any failure just means "send it".
async function findKnown(token: string, hash: string | null, album: string): Promise<Saved | null> {
  if (hash === null) return null;
  try {
    const res = await fetch("/e/" + token + "/photos/known", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash, album }),
    });
    if (!res.ok) return null;
    const text = await res.text();
    return JSON.parse(text).known === true ? parseSaved(text) : null;
  } catch {
    return null;
  }
}
