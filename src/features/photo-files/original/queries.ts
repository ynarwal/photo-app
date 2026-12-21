import { photoKeys } from "../queries";

export type OriginalTarget = { id: string; contentType: string; isAwaitingOriginal: boolean };

function parseTarget(row: Record<string, unknown> | null): OriginalTarget | null {
  if (!row) return null;
  const { id, content_type, awaiting_original } = row;
  const hasTypes = typeof id === "string" && typeof content_type === "string" && typeof awaiting_original === "number";
  if (!hasTypes) throw new Error("A photo has a column of the wrong type");
  return { id, contentType: content_type, isAwaitingOriginal: awaiting_original === 1 };
}

// The photo, when this guest is one of its uploaders. Null when it is gone or belongs to someone else.
export async function findOriginalTarget(env: Env, eventId: number, id: string, guestId: string): Promise<OriginalTarget | null> {
  const row = await env.DB.prepare(
    "SELECT id, content_type, awaiting_original FROM photos WHERE id = ?1 AND event_id = ?2 AND (guest_id = ?3 OR EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = ?1 AND guest_id = ?3))",
  )
    .bind(id, eventId, guestId)
    .first();
  return parseTarget(row);
}

// Whether any photo or unfinished upload still uses this id, so a stray original can be told apart from one on its way.
export async function isPhotoIdInUse(env: Env, eventId: number, id: string): Promise<boolean> {
  const used = await env.DB.prepare(
    "SELECT EXISTS (SELECT 1 FROM photos WHERE id = ?1 AND event_id = ?2) OR EXISTS (SELECT 1 FROM pending_uploads WHERE id = ?1 AND event_id = ?2) AS used",
  )
    .bind(id, eventId)
    .first("used");
  return used === 1;
}

export function headPhotoOriginal(env: Env, eventId: number, id: string): Promise<R2Object | null> {
  return env.PHOTOS.head(photoKeys(eventId, id).original);
}

export async function deletePhotoOriginal(env: Env, eventId: number, id: string): Promise<void> {
  await env.PHOTOS.delete(photoKeys(eventId, id).original);
}

// Stores the original unless one is already there, which another uploader's copy may be.
export async function putOriginalIfMissing(env: Env, eventId: number, photo: OriginalTarget, original: File): Promise<void> {
  await env.PHOTOS.put(photoKeys(eventId, photo.id).original, original.stream(), {
    httpMetadata: { contentType: photo.contentType },
    onlyIf: new Headers({ "if-none-match": "*" }),
  });
}

// Marks the photo complete with what the server measured. The hash is left empty when another photo in the event already has it.
export async function completeOriginal(env: Env, eventId: number, id: string, bytes: number, hash: string): Promise<boolean> {
  const result = await env.DB.prepare(
    `UPDATE photos SET awaiting_original = 0, original_bytes = ?3,
       content_hash = CASE WHEN EXISTS (SELECT 1 FROM photos AS other WHERE other.event_id = ?2 AND other.content_hash = ?4 AND other.id != ?1) THEN NULL ELSE ?4 END
     WHERE id = ?1 AND event_id = ?2 AND awaiting_original = 1`,
  )
    .bind(id, eventId, bytes, hash)
    .run();
  return result.meta.changes === 1;
}
