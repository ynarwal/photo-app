import type { AlbumsRow, PendingUploadsRow, PhotosRow } from "../../core/db-rows.generated";
import { EVENT_COLUMNS, EVENT_LIVE, guestId, newShareToken, type EventRow } from "../../core/event";
import { eventHost } from "../../core/host-session";
import { takePreloadedPhoto, type OpenEvent, type PreloadedPhoto } from "../../core/queries";
import { approvedVisibleSql, isRevealed, parseReveal, type RevealColumns } from "../../core/reveal";
import type { Flag } from "../ai-check";
import { parseZipLink, type ZipLink, type ZipRequest, type ZipViewer } from "./zip-link";

export type PhotoCopy = Pick<PhotosRow, "id" | "approved" | "content_type">;
export type ZipPhoto = Pick<PhotosRow, "id" | "guest_name" | "content_type"> & { at: number };
export type UploadChecks = { recent: { n: number; eventPhotos: number }; album: Pick<AlbumsRow, "id" | "event_id"> | undefined; copy: PhotoCopy | undefined };

export type Coordinates = { latitude: number; longitude: number };

export type NewPhoto = {
  id: string;
  eventId: number;
  guestName: string;
  guestId: string;
  contentType: string;
  originalBytes: number;
  albumId: number | null;
  pending: boolean;
  held: boolean;
  flag: Promise<Flag | null>;
  contentHash: string | null;
  width: number | null;
  height: number | null;
  takenAt: number | null;
  coordinates: Coordinates | null;
};
// How many photos the event holds, or null for no limit. Direct uploads started after `since` take up room too.
export type Room = { limit: number | null; since: number };
export type PhotoFiles = { original: File; thumb: File; display: File | null };

export function photoKeys(eventId: number, id: string): { original: string; thumb: string; display: string } {
  const folder = `events/${eventId}/${id}`;
  return { original: `${folder}/original`, thumb: `${folder}/thumb`, display: `${folder}/display` };
}

function findPhotoAccess(env: Env, eventId: number, id: string, guestId: string | null): Promise<(PreloadedPhoto & RevealColumns) | null> {
  return env.DB.prepare(
    "SELECT photos.approved, photos.held, photos.guest_id, photos.content_type, photos.awaiting_original, events.reveal_mode, events.reveal_at, EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3) AS is_co_uploader FROM photos JOIN events ON events.id = photos.event_id WHERE photos.id = ?1 AND photos.event_id = ?2",
  )
    .bind(id, eventId, guestId)
    .first<PreloadedPhoto & RevealColumns>();
}

// Not exported, and only viewablePhoto makes one, so a query that takes a ViewablePhoto can't run for a photo the visitor may not see.
class CheckedPhoto {
  protected readonly isViewable = true;
  constructor(
    readonly eventId: number,
    readonly id: string,
    readonly contentType: string,
    readonly awaitingOriginal: boolean,
  ) {}
}
export type ViewablePhoto = CheckedPhoto;

export async function viewablePhoto(request: Request, env: Env, event: OpenEvent, id: string): Promise<ViewablePhoto | null> {
  const gid = guestId(request, event.share_token);
  const preloaded = takePreloadedPhoto(env, id);
  const photo =
    preloaded !== undefined
      ? preloaded && { ...preloaded, reveal_mode: event.reveal_mode, reveal_at: event.reveal_at }
      : await findPhotoAccess(env, event.id, id, gid);
  if (!photo) return null;
  const allowed = new CheckedPhoto(event.id, id, photo.content_type, photo.awaiting_original === 1);
  const isPublic = photo.approved === 1 && photo.held === 0 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

// The event an emailed link's token belongs to, or the one a zip link names.
export function findEventToDownload(env: Env, token: string, linkedEventId: number | null): Promise<EventRow | null> {
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE (download_token = ? OR id = ?) AND ${EVENT_LIVE}`)
    .bind(token, linkedEventId, Date.now())
    .first<EventRow>();
}

export async function saveZipLink(env: Env, eventId: number, { viewer, isHost, photoIds }: ZipRequest, expiresAt: number): Promise<string> {
  const token = newShareToken();
  await env.DB.prepare("INSERT INTO zip_links (token, event_id, guest_id, sees_everyone, is_host, photo_ids, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(token, eventId, viewer.guestId, viewer.everyone ? 1 : 0, isHost ? 1 : 0, photoIds && photoIds.join(","), expiresAt)
    .run();
  return token;
}

export async function findZipLink(env: Env, token: string): Promise<ZipLink | null> {
  const link = await env.DB.prepare("SELECT * FROM zip_links WHERE token = ? AND expires_at > ?").bind(token, Date.now()).first();
  return link && parseZipLink(link);
}

export async function listZipPhotos(env: Env, eventId: number, viewer: ZipViewer, selected: string[] | null): Promise<ZipPhoto[]> {
  // One JSON list rather than a parameter per id, since D1 takes at most 100 parameters.
  const filter = selected ? " AND id IN (SELECT value FROM json_each(?4))" : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, COALESCE(taken_at, created_at) AS at FROM photos WHERE event_id = ?1 AND awaiting_original = 0 AND ${approvedVisibleSql("?2", "?3")}${filter} ORDER BY created_at, rowid`,
  )
    .bind(eventId, viewer.everyone ? 1 : 0, viewer.guestId, ...(selected ? [JSON.stringify(selected)] : []))
    .all<ZipPhoto>();
  return photos.results;
}

// R2 answers six requests at a time, so asking about this few photos is one short wait however big the event is.
const LOOKUPS_AT_ONCE = 6;

export async function originalSizes(env: Env, eventId: number, photoIds: string[]): Promise<Map<string, number>> {
  const prefix = `events/${eventId}/`;
  const sizes = new Map<string, number>();
  if (photoIds.length <= LOOKUPS_AT_ONCE) {
    const originals = await Promise.all(photoIds.map((id) => env.PHOTOS.head(`${prefix}${id}/original`)));
    for (const [i, id] of photoIds.entries()) {
      const original = originals[i];
      if (original) sizes.set(id, original.size);
    }
    return sizes;
  }
  let page: R2Objects | null = null;
  do {
    page = await env.PHOTOS.list(page?.truncated ? { prefix, cursor: page.cursor } : { prefix });
    for (const object of page.objects) {
      const [id, kind] = object.key.slice(prefix.length).split("/");
      if (kind === "original" && id) sizes.set(id, object.size);
    }
  } while (page.truncated);
  return sizes;
}

export async function readOriginal(env: Env, eventId: number, id: string): Promise<ReadableStream<Uint8Array> | null> {
  return (await env.PHOTOS.get(`events/${eventId}/${id}/original`))?.body ?? null;
}

export function headOriginal(env: Env, photo: ViewablePhoto): Promise<R2Object | null> {
  return env.PHOTOS.head(`events/${photo.eventId}/${photo.id}/original`);
}

export function getOriginalRange(env: Env, photo: ViewablePhoto, range: R2Range, onlyIf: Headers): Promise<R2ObjectBody | R2Object | null> {
  return env.PHOTOS.get(`events/${photo.eventId}/${photo.id}/original`, { range, onlyIf });
}

export function getPhotoFile(env: Env, photo: ViewablePhoto, kind: string, onlyIf: Headers): Promise<R2ObjectBody | R2Object | null> {
  return env.PHOTOS.get(`events/${photo.eventId}/${photo.id}/${kind}`, { onlyIf });
}

function copyStatement(env: Env, eventId: number, contentHash: string | null): D1PreparedStatement {
  return env.DB.prepare("SELECT id, approved, content_type FROM photos WHERE event_id = ? AND content_hash = ?").bind(eventId, contentHash);
}

function uploaderStatement(env: Env, photoId: string, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare(
    "INSERT OR IGNORE INTO photo_uploaders (photo_id, guest_id) SELECT id, ? FROM photos WHERE id = ? AND event_id = ? AND guest_id IS NOT ?",
  ).bind(guestId, photoId, eventId, guestId);
}

export function findCopy(env: Env, eventId: number, contentHash: string | null): Promise<PhotoCopy | null> {
  return copyStatement(env, eventId, contentHash).first<PhotoCopy>();
}

// A NULL parameter makes a read match nothing, so all three always run in one batch.
// eventPhotos includes photos still on their way straight to R2. It can be out of date by the time the photo is saved, so the inserts check for room again.
export async function uploadChecks(env: Env, eventId: number, limitGuestId: string | null, since: number, albumId: number | null, contentHash: string | null): Promise<UploadChecks> {
  const [recentRows, albumRows, copyRows] = await env.DB.batch([
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND guest_id = ?2 AND created_at > ?3) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?1 AND guest_id = ?2 AND created_at > ?3) AS n,
        (SELECT COUNT(*) FROM photos WHERE event_id = ?1) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?1 AND created_at > ?3) AS eventPhotos`,
    ).bind(eventId, limitGuestId, since),
    env.DB.prepare("SELECT id, event_id FROM albums WHERE id = ?").bind(albumId),
    copyStatement(env, eventId, contentHash),
  ]);
  return {
    recent: recentRows!.results[0] as UploadChecks["recent"],
    album: albumRows!.results[0] as UploadChecks["album"],
    copy: copyRows!.results[0] as PhotoCopy | undefined,
  };
}

// Null when the new photo went in, or "full" when others took the last room. Otherwise a parallel upload of the same file won, and this is its copy.
export async function storeNewPhoto(env: Env, photo: NewPhoto, { original, thumb, display }: PhotoFiles, room: Room): Promise<PhotoCopy | "full" | null> {
  const keys = photoKeys(photo.eventId, photo.id);
  const { contentHash } = photo;
  const puts = [
    env.PHOTOS.put(keys.original, original.stream(), { httpMetadata: { contentType: original.type }, ...(contentHash === null ? {} : { sha256: contentHash }) }),
    env.PHOTOS.put(keys.thumb, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
    display ? env.PHOTOS.put(keys.display, display.stream(), { httpMetadata: { contentType: "image/jpeg" } }) : null,
  ];
  try {
    await Promise.all(puts);
  } catch (err) {
    // Promise.all rejects early; let the other writes land so the delete removes them.
    await Promise.allSettled(puts);
    await env.PHOTOS.delete(Object.values(keys));
    throw err;
  }
  return insertPhoto(env, photo, room);
}

// Adds the row of a photo whose files are already in R2, and deletes the files when the row doesn't go in.
async function insertPhoto(env: Env, photo: NewPhoto, room: Room): Promise<PhotoCopy | "full" | null> {
  const files = Object.values(photoKeys(photo.eventId, photo.id));
  try {
    const flag = await photo.flag;
    const isApproved = !photo.pending && flag === null;
    const [inserted] = await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved, content_hash, original_bytes, width, height, taken_at, latitude, longitude, held, flag)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17 WHERE ?18 IS NULL OR ((SELECT COUNT(*) FROM photos WHERE event_id = ?2) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?2 AND created_at > ?19)) < ?18`,
      ).bind(photo.id, photo.eventId, photo.guestName, photo.contentType, Date.now(), photo.albumId, photo.guestId, isApproved ? 1 : 0, photo.contentHash, photo.originalBytes, photo.width, photo.height, photo.takenAt, photo.coordinates?.latitude ?? null, photo.coordinates?.longitude ?? null, photo.held ? 1 : 0, flag, room.limit, room.since),
      uploaderStatement(env, photo.id, photo.eventId, photo.guestId),
    ]);
    if (inserted!.meta.changes > 0) return null;
    // Our uploader row matched nothing, so a winner needs one.
    await env.PHOTOS.delete(files);
    const winner = await findCopy(env, photo.eventId, photo.contentHash);
    if (winner) return winner;
    if (room.limit === null) throw new Error("lost the race to a photo that is already gone");
    return "full";
  } catch (err) {
    await env.PHOTOS.delete(files);
    throw err;
  }
}

export type PendingUpload = Omit<PendingUploadsRow, "created_at" | "declared_hash" | "declared_original_bytes">;

// Holds room for one photo, or answers false when others took the last of it.
export async function addPendingUpload(env: Env, upload: PendingUpload, room: Room): Promise<boolean> {
  const added = await env.DB.prepare(
    `INSERT INTO pending_uploads (id, event_id, guest_id, content_type, album_id, width, height, taken_at, latitude, longitude, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 WHERE ?12 IS NULL OR ((SELECT COUNT(*) FROM photos WHERE event_id = ?2) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?2 AND created_at > ?13)) < ?12`,
  )
    .bind(upload.id, upload.event_id, upload.guest_id, upload.content_type, upload.album_id, upload.width, upload.height, upload.taken_at, upload.latitude, upload.longitude, Date.now(), room.limit, room.since)
    .run();
  return added.meta.changes > 0;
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

// Only one request can take the pending row, so a repeated finish can't record the photo twice or delete its files.
// The photo had room held for it when it started, so there is no limit here. The AI check comes first, so that room is given up only just before the photo takes it.
export async function recordPendingUpload(env: Env, photo: NewPhoto): Promise<PhotoCopy | "full" | null> {
  await photo.flag;
  const taken = await env.DB.prepare("DELETE FROM pending_uploads WHERE id = ?").bind(photo.id).run();
  if (taken.meta.changes === 0) throw new Error("this upload was already finished");
  return insertPhoto(env, photo, { limit: null, since: 0 });
}

export type UploadedSizes = { original: number; thumb: number; display: number };

export async function uploadedSizes(env: Env, eventId: number, id: string): Promise<UploadedSizes | null> {
  const keys = photoKeys(eventId, id);
  const [original, thumb, display] = await Promise.all([env.PHOTOS.head(keys.original), env.PHOTOS.head(keys.thumb), env.PHOTOS.head(keys.display)]);
  if (!original || !thumb || !display) return null;
  return { original: original.size, thumb: thumb.size, display: display.size };
}

export async function readThumb(env: Env, eventId: number, id: string): Promise<Blob> {
  const thumb = await env.PHOTOS.get(photoKeys(eventId, id).thumb);
  if (!thumb) throw new Error("the uploaded thumbnail is gone");
  return thumb.blob();
}

const CLEARED_AT_ONCE = 300;

export async function clearPendingUploads(env: Env, before: number): Promise<void> {
  for (;;) {
    const rows = await env.DB.prepare("SELECT * FROM pending_uploads WHERE created_at <= ? LIMIT ?").bind(before, CLEARED_AT_ONCE).all();
    const stale = rows.results.map(parsePendingUpload);
    if (stale.length === 0) return;
    await env.PHOTOS.delete(stale.flatMap((upload) => Object.values(photoKeys(upload.event_id, upload.id))));
    await env.DB.prepare("DELETE FROM pending_uploads WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(stale.map((upload) => upload.id))).run();
  }
}

// Files a photo added again from an album or a challenge, unless it is already in an album.
function fileStatement(env: Env, photoId: string, eventId: number, albumId: number | null): D1PreparedStatement {
  return env.DB.prepare(
    "UPDATE photos SET album_id = (SELECT id FROM albums WHERE id = ?3 AND event_id = ?2) WHERE id = ?1 AND event_id = ?2 AND album_id IS NULL",
  ).bind(photoId, eventId, albumId);
}

// Returns the album the photo ends up in, which is another one when it was already filed.
export async function addUploader(env: Env, photoId: string, eventId: number, guestId: string, albumId: number | null): Promise<number | null> {
  const [, , photos] = await env.DB.batch<Pick<PhotosRow, "album_id">>([
    uploaderStatement(env, photoId, eventId, guestId),
    fileStatement(env, photoId, eventId, albumId),
    env.DB.prepare("SELECT album_id FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId),
  ]);
  return photos?.results[0]?.album_id ?? null;
}

// Shows everyone a photo that was held because the guest who added it first was past the plan's limit.
export async function releaseHeld(env: Env, photoId: string, eventId: number): Promise<void> {
  await env.DB.prepare("UPDATE photos SET held = 0, shared_at = unixepoch() * 1000 WHERE id = ? AND event_id = ? AND held = 1").bind(photoId, eventId).run();
}
