import type { PhotoDetails } from "../_exif";
import type { Prepared } from "../_prepare";
import { CONNECTION_DROPPED, bytesPerSecond, isStalled, responseOutcome, stallTiming, type SendFailure } from "../_send-photo";

// `album` is where the photo ended up: a photo already in another album stays there.
export type Saved = { id: string; pending: boolean; saveName: string; album?: string };
export type UploadError = Error & { permanent?: boolean; final?: boolean; limited?: boolean; noAnswer?: boolean };
type Photo = { prepared: Prepared; album: string; details: PhotoDetails };

type SendWatch = {
  activity(): void;
  progress(pct: number): void;
  measured(bytesPerSecond: number): void;
};

export function permanent(message: string, final = false): UploadError {
  const err: UploadError = new Error(message);
  err.permanent = true;
  err.final = final;
  return err;
}

function errorFor(failure: SendFailure): UploadError {
  if (failure.kind === "turned-down") return permanent(failure.message);
  const err: UploadError = new Error(failure.message);
  if (failure.kind === "limited") err.limited = true;
  if (failure === CONNECTION_DROPPED) err.noAnswer = true;
  return err;
}

export function connectionDropped(): UploadError {
  return errorFor(CONNECTION_DROPPED);
}

function photoForm({ prepared, album, details }: Photo): FormData {
  const body = new FormData();
  body.append("original", prepared.original, prepared.originalName);
  body.append("album", album);
  body.append("width", String(prepared.width));
  body.append("height", String(prepared.height));
  if (details.takenAt !== null) body.append("taken_at", String(details.takenAt));
  if (details.location) {
    body.append("latitude", details.location.latitude.toFixed(6));
    body.append("longitude", details.location.longitude.toFixed(6));
  }
  body.append("thumb", prepared.thumb, "thumb.jpg");
  body.append("display", prepared.display, "display.jpg");
  return body;
}

export function sendPhoto(token: string, photo: Photo, { activity, progress, measured }: SendWatch): Promise<Saved> {
  const body = photoForm(photo);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/e/" + token + "/photos");
    const startedAt = Date.now();
    let lastMoveAt = startedAt;
    const { stallMs, checkEveryMs } = stallTiming((window as { uploadStallMs?: number }).uploadStallMs);
    const watchdog = setInterval(() => {
      if (!isStalled(Date.now(), lastMoveAt, stallMs)) return;
      clearInterval(watchdog);
      xhr.abort();
      reject(errorFor(CONNECTION_DROPPED));
    }, checkEveryMs);
    xhr.onloadend = () => clearInterval(watchdog);
    xhr.upload.onprogress = (p) => {
      lastMoveAt = Date.now();
      activity();
      if (p.lengthComputable) progress(Math.round((p.loaded / p.total) * 100));
    };
    xhr.onload = () => {
      activity();
      const outcome = responseOutcome(xhr.status, xhr.responseText);
      if (outcome.kind !== "saved") {
        reject(errorFor(outcome));
        return;
      }
      const sentBytes = [...body.values()].reduce((sum, part) => sum + (part instanceof Blob ? part.size : 0), 0);
      measured(bytesPerSecond(sentBytes, Date.now() - startedAt));
      resolve(JSON.parse(xhr.responseText) as Saved);
    };
    xhr.onerror = () => reject(errorFor(CONNECTION_DROPPED));
    xhr.send(body);
  });
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Asks the server whether the event already has this file; any failure just means "send it".
export async function findKnown(token: string, original: Blob, album: string): Promise<Saved | null> {
  try {
    const hash = await sha256Hex(original);
    const res = await fetch("/e/" + token + "/photos/known", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash, album }),
    });
    if (!res.ok) return null;
    const found = (await res.json()) as Saved & { known: boolean };
    return found.known ? found : null;
  } catch {
    return null;
  }
}
