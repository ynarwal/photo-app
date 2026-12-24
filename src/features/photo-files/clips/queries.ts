import type { PendingUploadsRow, PhotosRow } from "../../../core/db-rows.generated";
import { freeRoom, photoKeys, type Room, type ViewablePhoto } from "../queries";

export type ClipFile = "original" | "clip";
export type ClipSizes = { original: number; clip: number };
export type Still = { thumb: File; display: File };
export type NewClip = Pick<PendingUploadsRow, "id" | "event_id" | "guest_id" | "content_type" | "album_id" | "width" | "height" | "taken_at" | "latitude" | "longitude"> & { duration_ms: number; sizes: ClipSizes };
export type PendingClip = Omit<NewClip, "sizes"> & { sizes: ClipSizes; uploadIds: { original: string; clip: string | null } };

const COPY_TYPE = "video/mp4";

// Stores the still pictures and opens an upload in parts for the original, and for the compressed copy when there is one.
// Answers false when others took the last of the event's room.
export async function addPendingClip(env: Env, clip: NewClip, still: Still, room: Room): Promise<boolean> {
  const keys = photoKeys(clip.event_id, clip.id);
  const [original, copy] = await Promise.all([
    env.PHOTOS.createMultipartUpload(keys.original, { httpMetadata: { contentType: clip.content_type } }),
    clip.sizes.clip > 0 ? env.PHOTOS.createMultipartUpload(keys.clip, { httpMetadata: { contentType: COPY_TYPE } }) : null,
  ]);
  const added = await env.DB.prepare(
    `INSERT INTO pending_uploads (id, event_id, guest_id, content_type, album_id, width, height, taken_at, latitude, longitude, created_at, duration_ms, declared_original_bytes, declared_clip_bytes, original_upload_id, clip_upload_id)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?14, ?15, ?16, ?17, ?18
      WHERE ?12 IS NULL OR (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM photos WHERE event_id = ?2) + (SELECT COUNT(*) + 9 * COUNT(duration_ms) FROM pending_uploads WHERE event_id = ?2 AND created_at > ?13 AND room_freed_at IS NULL) + 10 <= ?12`,
  )
    .bind(clip.id, clip.event_id, clip.guest_id, clip.content_type, clip.album_id, clip.width, clip.height, clip.taken_at, clip.latitude, clip.longitude, Date.now(), room.limit, room.since, clip.duration_ms, clip.sizes.original, clip.sizes.clip, original.uploadId, copy?.uploadId ?? null)
    .run();
  if (added.meta.changes === 0) {
    await Promise.all([original.abort(), copy?.abort()]);
    return false;
  }
  try {
    await Promise.all([
      env.PHOTOS.put(keys.thumb, still.thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
      env.PHOTOS.put(keys.display, still.display.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
    ]);
  } catch (error) {
    // The phone never gets this upload's id, so it can't finish it.
    await freeRoom(env, clip.event_id, clip.guest_id, [clip.id]);
    throw error;
  }
  return true;
}

function parsePendingClip(row: Record<string, unknown>): PendingClip {
  const { id, event_id, guest_id, content_type, duration_ms, declared_original_bytes, declared_clip_bytes, original_upload_id, clip_upload_id } = row;
  const hasTypes = typeof id === "string" && typeof event_id === "number" && typeof guest_id === "string" && typeof content_type === "string" && typeof duration_ms === "number";
  const hasFiles = typeof declared_original_bytes === "number" && typeof declared_clip_bytes === "number" && typeof original_upload_id === "string";
  if (!hasTypes || !hasFiles) throw new Error("A pending clip has a column of the wrong type");
  const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null);
  return {
    id, event_id, guest_id, content_type, duration_ms,
    album_id: numberOrNull(row.album_id),
    width: numberOrNull(row.width),
    height: numberOrNull(row.height),
    taken_at: numberOrNull(row.taken_at),
    latitude: numberOrNull(row.latitude),
    longitude: numberOrNull(row.longitude),
    sizes: { original: declared_original_bytes, clip: declared_clip_bytes },
    uploadIds: { original: original_upload_id, clip: typeof clip_upload_id === "string" ? clip_upload_id : null },
  };
}

export async function findPendingClip(env: Env, eventId: number, id: string, guestId: string, since: number): Promise<PendingClip | null> {
  const row = await env.DB.prepare("SELECT * FROM pending_uploads WHERE id = ? AND event_id = ? AND guest_id = ? AND created_at > ? AND duration_ms IS NOT NULL").bind(id, eventId, guestId, since).first();
  return row ? parsePendingClip(row) : null;
}

// The bytes stream through to R2, so a part never sits whole in the Worker's memory. R2 refuses a part that isn't exactly `bytes` long.
export async function storePart(env: Env, clip: PendingClip, file: ClipFile, partNumber: number, body: ReadableStream<Uint8Array>, bytes: number): Promise<string> {
  const uploadId = clip.uploadIds[file];
  if (uploadId === null) throw new Error("this clip has no compressed copy");
  const { readable, writable } = new FixedLengthStream(bytes);
  const upload = env.PHOTOS.resumeMultipartUpload(photoKeys(clip.event_id, clip.id)[file], uploadId);
  const [part] = await Promise.all([upload.uploadPart(partNumber, readable), body.pipeTo(writable)]);
  return part.etag;
}

// Joins a file's parts. A finish sent twice finds the file already joined.
export async function joinParts(env: Env, clip: PendingClip, file: ClipFile, etags: string[]): Promise<R2Object> {
  const key = photoKeys(clip.event_id, clip.id)[file];
  const joined = await env.PHOTOS.head(key);
  if (joined) return joined;
  const uploadId = clip.uploadIds[file];
  if (uploadId === null) throw new Error("this clip has no compressed copy");
  return env.PHOTOS.resumeMultipartUpload(key, uploadId).complete(etags.map((etag, i) => ({ etag, partNumber: i + 1 })));
}

export type RecordedClip = Pick<PhotosRow, "approved" | "content_type" | "album_id">;

function parseRecordedClip({ approved, content_type, album_id }: Record<string, unknown>): RecordedClip {
  if (typeof approved !== "number" || typeof content_type !== "string") throw new Error("A clip has a column of the wrong type");
  return { approved, content_type, album_id: typeof album_id === "number" ? album_id : null };
}

export async function findRecordedClip(env: Env, eventId: number, id: string, guestId: string): Promise<RecordedClip | null> {
  const row = await env.DB.prepare("SELECT approved, content_type, album_id FROM photos WHERE id = ? AND event_id = ? AND guest_id = ? AND duration_ms IS NOT NULL").bind(id, eventId, guestId).first();
  return row ? parseRecordedClip(row) : null;
}

export type ClipRange = { offset: number; length?: number } | { suffix: number };

// The compressed copy, or the original when the guest's phone couldn't make one.
export async function getClip(env: Env, photo: ViewablePhoto, range: ClipRange | null, onlyIf: Headers): Promise<R2ObjectBody | R2Object | null> {
  const keys = photoKeys(photo.eventId, photo.id);
  const options = { onlyIf, ...(range ? { range } : {}) };
  return (await env.PHOTOS.get(keys.clip, options)) ?? env.PHOTOS.get(keys.original, options);
}

export async function clipSize(env: Env, photo: ViewablePhoto): Promise<number | null> {
  const keys = photoKeys(photo.eventId, photo.id);
  const object = (await env.PHOTOS.head(keys.clip)) ?? (await env.PHOTOS.head(keys.original));
  return object?.size ?? null;
}
