import { photoKeys } from "../queries";

// Only findOriginalStep makes one, so the original routes act only for an uploader of a photo still awaiting its original.
class PhotoAwaitingOriginal {
  protected readonly isAwaitingOriginal = true;
  constructor(
    readonly eventId: number,
    readonly id: string,
    readonly contentType: string,
  ) {}
}
export type AwaitingOriginal = PhotoAwaitingOriginal;

export type OriginalStep = { state: "gone" } | { state: "not-theirs" } | { state: "complete" } | { state: "awaiting"; photo: AwaitingOriginal };

export async function findOriginalStep(env: Env, eventId: number, id: string, guestId: string | null): Promise<OriginalStep> {
  const row = await env.DB.prepare(
    "SELECT content_type, awaiting_original, (guest_id = ?3 OR EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3)) AS is_uploader FROM photos WHERE id = ?1 AND event_id = ?2",
  )
    .bind(id, eventId, guestId)
    .first();
  if (!row) return { state: "gone" };
  if (row.is_uploader !== 1) return { state: "not-theirs" };
  if (row.awaiting_original !== 1) return { state: "complete" };
  if (typeof row.content_type !== "string") throw new Error("A photo has a content type of the wrong type");
  return { state: "awaiting", photo: new PhotoAwaitingOriginal(eventId, id, row.content_type) };
}

export function getOriginal(env: Env, eventId: number, id: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(photoKeys(eventId, id).original);
}

export async function deleteOriginal(env: Env, eventId: number, id: string): Promise<void> {
  await env.PHOTOS.delete(photoKeys(eventId, id).original);
}

// Another uploader's copy may already be there, and it stays.
export async function storeOriginalIfMissing(env: Env, photo: AwaitingOriginal, original: File): Promise<void> {
  await env.PHOTOS.put(photoKeys(photo.eventId, photo.id).original, original.stream(), {
    httpMetadata: { contentType: original.type },
    onlyIf: new Headers({ "if-none-match": "*" }),
  });
}

// The checked hash replaces the declared one, or is left out when another photo in the event has it, since the hash is unique per event.
// "gone" when the photo was deleted while its original was on its way.
export async function markOriginalArrived(env: Env, photo: AwaitingOriginal, bytes: number, contentHash: string): Promise<"complete" | "gone"> {
  const [, found] = await env.DB.batch([
    env.DB.prepare(
      "UPDATE photos SET awaiting_original = 0, original_bytes = ?3, content_hash = CASE WHEN EXISTS (SELECT 1 FROM photos AS other WHERE other.event_id = ?2 AND other.content_hash = ?4 AND other.id <> ?1) THEN NULL ELSE ?4 END WHERE id = ?1 AND event_id = ?2 AND awaiting_original = 1",
    ).bind(photo.id, photo.eventId, bytes, contentHash),
    env.DB.prepare("SELECT 1 AS found FROM photos WHERE id = ? AND event_id = ?").bind(photo.id, photo.eventId),
  ]);
  return found?.results.length ? "complete" : "gone";
}
