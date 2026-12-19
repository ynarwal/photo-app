import type { AlbumsRow, PhotosRow } from "../../core/db-rows.generated";
import { EVENT_COLUMNS, EVENT_LIVE, guestId, type EventRow } from "../../core/event";
import { eventHost } from "../../core/host-session";
import { takePreloadedPhoto, type OpenEvent, type PreloadedPhoto } from "../../core/queries";
import { approvedVisibleSql, isRevealed, parseReveal, type RevealColumns } from "../../core/reveal";
import type { Flag } from "../ai-check";

export type PhotoCopy = Pick<PhotosRow, "id" | "approved" | "content_type">;
export type ZipPhoto = Pick<PhotosRow, "id" | "guest_name" | "content_type"> & { at: number };
export type ZipViewer = { everyone: boolean; guestId: string | null };
export type UploadChecks = { recent: { n: number }; album: Pick<AlbumsRow, "id" | "event_id"> | undefined; copy: PhotoCopy | undefined };

export type Coordinates = { latitude: number; longitude: number };

export type NewPhoto = {
  id: string;
  eventId: number;
  guestName: string;
  guestId: string;
  original: File;
  thumb: File;
  display: File | null;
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

function findPhotoAccess(env: Env, eventId: number, id: string, guestId: string | null): Promise<(PreloadedPhoto & RevealColumns) | null> {
  return env.DB.prepare(
    "SELECT photos.approved, photos.held, photos.guest_id, photos.content_type, events.reveal_mode, events.reveal_at, EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3) AS is_co_uploader FROM photos JOIN events ON events.id = photos.event_id WHERE photos.id = ?1 AND photos.event_id = ?2",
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
  const allowed = new CheckedPhoto(event.id, id, photo.content_type);
  const isPublic = photo.approved === 1 && photo.held === 0 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

export function findEventByDownloadToken(env: Env, token: string): Promise<EventRow | null> {
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE download_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<EventRow>();
}

export async function listZipPhotos(env: Env, eventId: number, viewer: ZipViewer, selected: string[] | null): Promise<ZipPhoto[]> {
  const filter = selected ? ` AND id IN (${selected.map((_, i) => `?${i + 4}`).join(",")})` : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, COALESCE(taken_at, created_at) AS at FROM photos WHERE event_id = ?1 AND ${approvedVisibleSql("?2", "?3")}${filter} ORDER BY created_at, rowid`,
  )
    .bind(eventId, viewer.everyone ? 1 : 0, viewer.guestId, ...(selected ?? []))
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
export async function uploadChecks(env: Env, eventId: number, limitGuestId: string | null, since: number, albumId: number | null, contentHash: string | null): Promise<UploadChecks> {
  const [recentRows, albumRows, copyRows] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND guest_id = ? AND created_at > ?").bind(eventId, limitGuestId, since),
    env.DB.prepare("SELECT id, event_id FROM albums WHERE id = ?").bind(albumId),
    copyStatement(env, eventId, contentHash),
  ]);
  return {
    recent: recentRows!.results[0] as { n: number },
    album: albumRows!.results[0] as UploadChecks["album"],
    copy: copyRows!.results[0] as PhotoCopy | undefined,
  };
}

// Null when the new photo went in. Otherwise a parallel upload of the same file won, and this is its copy.
export async function storeNewPhoto(env: Env, photo: NewPhoto): Promise<PhotoCopy | null> {
  const originalKey = `events/${photo.eventId}/${photo.id}/original`;
  const thumbKey = `events/${photo.eventId}/${photo.id}/thumb`;
  const displayKey = `events/${photo.eventId}/${photo.id}/display`;
  const { original, thumb, display, contentHash } = photo;
  const puts = [
    env.PHOTOS.put(originalKey, original.stream(), { httpMetadata: { contentType: original.type }, ...(contentHash === null ? {} : { sha256: contentHash }) }),
    env.PHOTOS.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
    display ? env.PHOTOS.put(displayKey, display.stream(), { httpMetadata: { contentType: "image/jpeg" } }) : null,
  ];
  try {
    await Promise.all(puts);
    const flag = await photo.flag;
    const isApproved = !photo.pending && flag === null;
    const [inserted] = await env.DB.batch([
      env.DB.prepare(
        "INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved, content_hash, original_bytes, width, height, taken_at, latitude, longitude, held, flag) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(photo.id, photo.eventId, photo.guestName, original.type, Date.now(), photo.albumId, photo.guestId, isApproved ? 1 : 0, contentHash, original.size, photo.width, photo.height, photo.takenAt, photo.coordinates?.latitude ?? null, photo.coordinates?.longitude ?? null, photo.held ? 1 : 0, flag),
      uploaderStatement(env, photo.id, photo.eventId, photo.guestId),
    ]);
    // Lost the race: our uploader row matched nothing, so the winner needs one.
    const lostRace = inserted!.meta.changes === 0;
    if (!lostRace) return null;
    await env.PHOTOS.delete([originalKey, thumbKey, displayKey]);
    const winner = await findCopy(env, photo.eventId, contentHash);
    return { id: winner!.id, approved: winner!.approved, content_type: winner!.content_type };
  } catch (err) {
    // Promise.all rejects early; let the other writes land so the delete removes them.
    await Promise.allSettled(puts);
    await env.PHOTOS.delete([originalKey, thumbKey, displayKey]);
    throw err;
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
  await env.DB.prepare("UPDATE photos SET held = 0 WHERE id = ? AND event_id = ? AND held = 1").bind(photoId, eventId).run();
}
