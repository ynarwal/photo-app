import type { PendingUploadsRow } from "../../../core/db-rows.generated";
import { OPENING_BYTES } from "../image-bytes";
import { checkStatements, photoKeys, readChecks, type Room, type UploadChecks } from "../queries";

type ClipColumn = "duration_ms" | "declared_clip_bytes" | "original_upload_id" | "clip_upload_id";
export type PendingUpload = Omit<PendingUploadsRow, "created_at" | "declared_hash" | "declared_original_bytes" | "room_freed_at" | ClipColumn>;

type Limits = { room: Room; guestId: string | null; perHour: number };

// Checks a photo and holds room for it in one transaction. The conditions on the row are the refusals the caller makes from the checks,
// so a photo it refuses holds nothing, and isHeld is false without a refusal only when others took the last room.
export async function holdRoom(env: Env, upload: PendingUpload, { room, guestId, perHour }: Limits): Promise<{ checks: UploadChecks; isHeld: boolean }> {
  const statements = checkStatements(env, upload.event_id, guestId, room.since, upload.album_id, null);
  const hold = env.DB.prepare(
    `INSERT INTO pending_uploads (id, event_id, guest_id, content_type, album_id, width, height, taken_at, latitude, longitude, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
      WHERE (?12 IS NULL OR (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM photos WHERE event_id = ?2) + (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM pending_uploads WHERE event_id = ?2 AND created_at > ?13 AND room_freed_at IS NULL) + 1 <= ?12)
        AND (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM photos WHERE event_id = ?2 AND guest_id = ?14 AND created_at > ?13) + (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM pending_uploads WHERE event_id = ?2 AND guest_id = ?14 AND created_at > ?13) + 1 <= ?15
        AND NOT EXISTS (SELECT 1 FROM albums WHERE id = ?5 AND event_id <> ?2)`,
  ).bind(upload.id, upload.event_id, upload.guest_id, upload.content_type, upload.album_id, upload.width, upload.height, upload.taken_at, upload.latitude, upload.longitude, Date.now(), room.limit, room.since, guestId, perHour);
  const results = await env.DB.batch([...statements, hold]);
  return { checks: readChecks(results), isHeld: (results.at(-1)?.meta.changes ?? 0) > 0 };
}

function parsePendingUpload(row: Record<string, unknown>): PendingUpload {
  const { id, event_id, guest_id, content_type } = row;
  const hasTypes = typeof id === "string" && typeof event_id === "number" && typeof guest_id === "string" && typeof content_type === "string";
  if (!hasTypes) throw new Error("A pending upload has a column of the wrong type");
  const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null);
  return { id, event_id, guest_id, content_type, album_id: numberOrNull(row.album_id), width: numberOrNull(row.width), height: numberOrNull(row.height), taken_at: numberOrNull(row.taken_at), latitude: numberOrNull(row.latitude), longitude: numberOrNull(row.longitude) };
}

export async function findPendingUpload(env: Env, eventId: number, id: string, guestId: string, since: number): Promise<PendingUpload | null> {
  const row = await env.DB.prepare("SELECT * FROM pending_uploads WHERE id = ? AND event_id = ? AND guest_id = ? AND created_at > ?").bind(id, eventId, guestId, since).first();
  return row ? parsePendingUpload(row) : null;
}

export type UploadedSizes = { original: number; thumb: number; display: number };
export type Openings = { original: Uint8Array; thumb: Uint8Array; display: Uint8Array };

async function opening(env: Env, key: string): Promise<{ size: number; bytes: Uint8Array } | null> {
  const object = await env.PHOTOS.get(key, { range: { offset: 0, length: OPENING_BYTES } });
  return object ? { size: object.size, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
}

// The caller must read `original` or cancel it.
export async function uploadedFiles(env: Env, eventId: number, id: string): Promise<{ sizes: UploadedSizes; openings: Openings; original: ReadableStream<Uint8Array> } | null> {
  const keys = photoKeys(eventId, id);
  const [original, originalStart, thumb, display] = await Promise.all([env.PHOTOS.get(keys.original), opening(env, keys.original), opening(env, keys.thumb), opening(env, keys.display)]);
  if (original && originalStart && thumb && display) {
    return { sizes: { original: original.size, thumb: thumb.size, display: display.size }, openings: { original: originalStart.bytes, thumb: thumb.bytes, display: display.bytes }, original: original.body };
  }
  await original?.body.cancel();
  return null;
}

// Throws away a photo sent straight to R2 that is refused once it arrives.
export async function dropPendingUpload(env: Env, eventId: number, id: string): Promise<void> {
  await env.PHOTOS.delete(Object.values(photoKeys(eventId, id)));
  await env.DB.prepare("DELETE FROM pending_uploads WHERE id = ? AND event_id = ?").bind(id, eventId).run();
}

// Throws away the parts of a clip that never finished. R2 refuses when it already has, or when the clip did finish.
async function abandonParts(env: Env, row: Record<string, unknown>): Promise<void> {
  const keys = photoKeys(Number(row.event_id), String(row.id));
  const unfinished: [string, unknown][] = [[keys.original, row.original_upload_id], [keys.clip, row.clip_upload_id]];
  for (const [key, uploadId] of unfinished) {
    if (typeof uploadId !== "string") continue;
    await env.PHOTOS.resumeMultipartUpload(key, uploadId).abort().catch((error: unknown) => console.warn(`could not abandon the parts of ${key}: ${String(error)}`));
  }
}

// R2 deletes at most 1,000 files in one call, and each upload may have four.
const CLEARED_AT_ONCE = 250;

export async function clearPendingUploads(env: Env, before: number): Promise<void> {
  for (;;) {
    const rows = await env.DB.prepare("SELECT * FROM pending_uploads WHERE created_at <= ? LIMIT ?").bind(before, CLEARED_AT_ONCE).all();
    const stale = rows.results.map(parsePendingUpload);
    if (stale.length === 0) return;
    await Promise.all(rows.results.map((row) => abandonParts(env, row)));
    await env.PHOTOS.delete(stale.flatMap((upload) => Object.values(photoKeys(upload.event_id, upload.id))));
    await env.DB.prepare("DELETE FROM pending_uploads WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(stale.map((upload) => upload.id))).run();
  }
}
