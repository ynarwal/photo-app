// What the upload queue sends next, how long a photo waits before it is tried again, and what follows an original's answer.
import type { OriginalOutcome } from "./_send-photo";

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
export const MAX_AUTO_RETRIES = 6;

export function retryDelayMs(attempts: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempts);
}

type QueuedPhoto = { state: string; prepared: object | null; prepareFailure: string | null };
type QueuedOriginal = { state: string };

export type Next<P, O> = { kind: "small copies"; item: P } | { kind: "original"; item: O } | null;

// A photo's small copies put it in the event, so they go before any original. An original waits while any photo is
// still queued or being prepared, but not for one that is sending, backing off before a retry, or failed.
export function nextToSend<P extends QueuedPhoto, O extends QueuedOriginal>(photos: readonly P[], originals: readonly O[]): Next<P, O> {
  const photo = photos.find((p) => p.state === "waiting" && (p.prepared !== null || p.prepareFailure !== null));
  if (photo) return { kind: "small copies", item: photo };
  const isPhotoQueued = photos.some((p) => p.state === "waiting" || p.state === "saving");
  if (isPhotoQueued) return null;
  const original = originals.find((o) => o.state === "waiting");
  return original ? { kind: "original", item: original } : null;
}

// "done" drops the stored photo: its original arrived, or the photo is gone. A refused original will never arrive, so it
// is dropped too, and the photo stays in the event without it. A paused original starts again when the signal returns.
export type AfterOriginal = "done" | "give up" | "retry" | "pause";

export function afterOriginal(outcome: OriginalOutcome, attempts: number): AfterOriginal {
  if (outcome.kind === "complete" || outcome.kind === "gone") return "done";
  if (outcome.kind === "turned-down") return "give up";
  return attempts >= MAX_AUTO_RETRIES ? "pause" : "retry";
}
