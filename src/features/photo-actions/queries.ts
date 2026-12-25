import type { AlbumsRow, CommentsRow, LikesRow, PhotosRow } from "../../core/db-rows.generated";
import { PHOTO_TABLES } from "../../core/photos";
import { SHARED_SQL } from "../../core/reveal";
import type { ViewablePhoto } from "../photo-files";
import { GUEST_LIMITS } from "../plans";

export async function saveAlbum(env: Env, eventId: number, name: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(eventId, name, Date.now())
    .first<Pick<AlbumsRow, "id">>();
  return row!.id;
}

export async function saveAlbumName(env: Env, eventId: number, albumId: number, name: string): Promise<boolean> {
  const renamed = await env.DB.prepare("UPDATE albums SET name = ? WHERE id = ? AND event_id = ?").bind(name, albumId, eventId).run();
  return renamed.meta.changes !== 0;
}

export async function deleteAlbum(env: Env, eventId: number, albumId: number): Promise<boolean> {
  const [, deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE photos SET album_id = NULL WHERE album_id = ? AND event_id = ?").bind(albumId, eventId),
    env.DB.prepare("DELETE FROM albums WHERE id = ? AND event_id = ?").bind(albumId, eventId),
  ]);
  return deleted!.meta.changes !== 0;
}

// False when the photo or the album isn't in the event.
export async function savePhotoAlbum(env: Env, eventId: number, photoId: string, albumId: number | null): Promise<boolean> {
  const moved = await env.DB.prepare("UPDATE photos SET album_id = ?1 WHERE id = ?2 AND event_id = ?3 AND (?1 IS NULL OR EXISTS (SELECT 1 FROM albums WHERE id = ?1 AND event_id = ?3))")
    .bind(albumId, photoId, eventId)
    .run();
  return moved.meta.changes !== 0;
}

// Likes and unlikes together. Far above what a guest at the party taps, so only a stuck phone or a script meets it.
export const LIKES_PER_HOUR = 500;
const HOUR_MS = 60 * 60 * 1000;

// The host is never limited. Null back means the guest is over the hourly limit and nothing changed.
export async function saveLike(env: Env, photo: ViewablePhoto, guest: { id: string; name: string; isHost: boolean }, liked: boolean): Promise<number | null> {
  const now = Date.now();
  // ?1 event, ?2 guest, ?3 an hour ago, ?4 the limit, ?5 host, ?6 now, then ?7 photo and ?8 name. Both writes check the count before either adds to it.
  const limitArgs = [photo.eventId, guest.id, now - HOUR_MS, LIKES_PER_HOUR, guest.isHost ? 1 : 0, now];
  const change = liked
    ? env.DB.prepare(
        `INSERT OR IGNORE INTO guest_likes (photo_id, guest_id, guest_name, created_at) SELECT ?7, ?2, ?8, ?6
          WHERE ?5 = 1 OR (SELECT COUNT(*) FROM like_attempts WHERE event_id = ?1 AND guest_id = ?2 AND attempted_at > ?3) < ?4`,
      ).bind(...limitArgs, photo.id, guest.name)
    : env.DB.prepare(
        `DELETE FROM guest_likes WHERE photo_id = ?7 AND guest_id = ?2
          AND (?5 = 1 OR (SELECT COUNT(*) FROM like_attempts WHERE event_id = ?1 AND guest_id = ?2 AND attempted_at > ?3) < ?4)`,
      ).bind(...limitArgs, photo.id);
  const counted = env.DB.prepare(
    `INSERT INTO like_attempts (event_id, guest_id, attempted_at) SELECT ?1, ?2, ?6
      WHERE ?5 = 0 AND (SELECT COUNT(*) FROM like_attempts WHERE event_id = ?1 AND guest_id = ?2 AND attempted_at > ?3) < ?4 RETURNING 1 AS n`,
  ).bind(...limitArgs);
  const total = env.DB.prepare("SELECT (SELECT COUNT(*) FROM guest_likes WHERE photo_id = ?1) + (SELECT COUNT(*) FROM likes WHERE photo_id = ?1) AS n").bind(photo.id);
  const [, attempt, count] = await env.DB.batch<{ n: number }>([change, counted, total]);
  const isRefused = !guest.isHost && attempt?.results.length === 0;
  return isRefused ? null : (count?.results[0]?.n ?? 0);
}

export async function deleteOldLikeAttempts(env: Env, now: number): Promise<void> {
  await env.DB.prepare("DELETE FROM like_attempts WHERE attempted_at <= ?").bind(now - HOUR_MS).run();
}

export async function loadLikers(env: Env, photo: ViewablePhoto): Promise<string[]> {
  const rows = await env.DB.prepare(
    `SELECT guest_name, created_at, 1 AS is_new, rowid AS seq FROM guest_likes WHERE photo_id = ?1
      UNION ALL SELECT guest_name, created_at, 0, rowid FROM likes WHERE photo_id = ?1
      ORDER BY created_at DESC, is_new DESC, seq DESC`,
  )
    .bind(photo.id)
    .all<Pick<LikesRow, "guest_name">>();
  return rows.results.map((row) => row.guest_name);
}

// False when the photo is the guest's own, which they can't report.
export async function saveReport(env: Env, photo: ViewablePhoto, guestId: string): Promise<boolean> {
  const [owned] = await env.DB.batch([
    env.DB.prepare("SELECT 1 FROM photos WHERE id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))").bind(photo.id, guestId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO photo_reports (photo_id, guest_id, created_at)
        SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM photos WHERE id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)))`,
    ).bind(photo.id, guestId, Date.now()),
  ]);
  return owned?.results.length === 0;
}

export async function saveStar(env: Env, eventId: number, photoId: string, starredAt: number | null): Promise<boolean> {
  const changed = await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ? AND event_id = ?")
    .bind(starredAt, photoId, eventId)
    .run();
  return changed.meta.changes !== 0;
}

export async function saveCover(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const changed = await env.DB.prepare(`UPDATE events SET cover_photo_id = ? WHERE id = ? AND EXISTS (SELECT 1 FROM photos WHERE id = ? AND event_id = ? AND ${SHARED_SQL})`)
    .bind(photoId, eventId, photoId, eventId)
    .run();
  return changed.meta.changes !== 0;
}

export type ListedComment = Pick<CommentsRow, "id" | "guest_name" | "body" | "created_at"> & { by_host: boolean };

export async function loadComments(env: Env, photo: ViewablePhoto): Promise<ListedComment[]> {
  const rows = await env.DB.prepare("SELECT id, guest_name, body, created_at, by_host FROM comments WHERE photo_id = ? ORDER BY id")
    .bind(photo.id)
    .all<Pick<CommentsRow, "id" | "guest_name" | "body" | "created_at" | "by_host">>();
  return rows.results.map((row) => ({ ...row, by_host: row.by_host === 1 }));
}

// Far above what a guest at the party writes, so only a stuck phone or a script meets it.
export const COMMENTS_PER_HOUR = 100;

// The author's guest id is null for the host, who is never limited and whose comments are marked as the host's. Null back means the guest is over the hourly limit and nothing was saved.
export async function saveComment(env: Env, photo: ViewablePhoto, author: { name: string; guestId: string | null }, body: string, createdAt: number): Promise<number | null> {
  const row = await env.DB.prepare(
    `INSERT INTO comments (photo_id, guest_name, body, created_at, guest_id, by_host) SELECT ?1, ?2, ?3, ?4, ?5, ?5 IS NULL
      WHERE ?5 IS NULL OR (SELECT COUNT(*) FROM comments JOIN photos ON photos.id = comments.photo_id
        WHERE comments.guest_id = ?5 AND photos.event_id = ?6 AND comments.created_at > ?7) < ?8
      RETURNING id`,
  )
    .bind(photo.id, author.name, body, createdAt, author.guestId, photo.eventId, createdAt - HOUR_MS, COMMENTS_PER_HOUR)
    .first<Pick<CommentsRow, "id">>();
  return row?.id ?? null;
}

export async function deleteComment(env: Env, photo: ViewablePhoto, commentId: number): Promise<boolean> {
  const deleted = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = ?)")
    .bind(commentId, photo.id, photo.eventId)
    .run();
  return deleted.meta.changes !== 0;
}

export async function loadPhotoIdsBy(env: Env, eventId: number, guestName: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND guest_name = ?").bind(eventId, guestName).all<Pick<PhotosRow, "id">>();
  return rows.results.map((row) => row.id);
}

export async function loadPhotosLeft(env: Env, eventId: number, ids: string[]): Promise<Set<string>> {
  const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(eventId, JSON.stringify(ids))
    .all();
  return new Set(rows.results.flatMap(({ id }) => (typeof id === "string" ? [id] : [])));
}

export type ClearFiles = () => Promise<void>;
export type LeftPhoto = { kind: "deleted"; clearFiles: ClearFiles } | { kind: "left" } | { kind: "not-theirs" };

// A guest's own photo goes to another guest who added the same file, or is deleted when nobody else did. It is all one
// batch, and every step needs the guest to still own the photo, so a second tap can't delete the next guest's photo.
// The next guest is the one counted earliest, and the plan's limit decides whether their photo is held.
// Claims don't record a name, so it comes from that guest's latest other photo, if they have one.
// A co-uploader only drops their own claim; the first uploader's photo stays.
export async function leavePhoto(env: Env, eventId: number, photoId: string, guestId: string): Promise<LeftPhoto> {
  const own = env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND guest_id = ?").bind(photoId, eventId, guestId);
  const handOver = env.DB.prepare(
    `UPDATE photos SET guest_id = next.guest_id,
        guest_name = COALESCE(
          (SELECT other.guest_name FROM photos AS other WHERE other.event_id = ?2 AND other.guest_id = next.guest_id ORDER BY other.created_at DESC LIMIT 1),
          'A guest'),
        held = COALESCE(next.ahead >= (SELECT json_extract(?4, '$.' || plan) FROM events WHERE id = ?2), 0)
      FROM (
        SELECT claim.guest_id, (SELECT COUNT(*) FROM event_guests WHERE event_id = ?2 AND rowid < counted.rowid) AS ahead
        FROM photo_uploaders AS claim LEFT JOIN event_guests AS counted ON counted.event_id = ?2 AND counted.guest_id = claim.guest_id
        WHERE claim.photo_id = ?1 ORDER BY counted.rowid LIMIT 1
      ) AS next
      WHERE photos.id = ?1 AND photos.event_id = ?2 AND photos.guest_id = ?3`,
  ).bind(photoId, eventId, guestId, JSON.stringify(GUEST_LIMITS));
  const dropClaim = env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id = ?1 AND guest_id = (SELECT guest_id FROM photos WHERE id = ?1 AND event_id = ?2)").bind(photoId, eventId);
  const dropOwnClaim = env.DB.prepare("DELETE FROM photo_uploaders WHERE guest_id = ?1 AND photo_id IN (SELECT id FROM photos WHERE id = ?2 AND event_id = ?3)").bind(guestId, photoId, eventId);
  const results = await env.DB.batch([own, dropOwnClaim, handOver, dropClaim, ...deleteStatements(env, eventId, photoId, guestId)]);
  const [owned, droppedClaim] = results;
  if (isPhotoDeleted(results)) return { kind: "deleted", clearFiles: () => clearFiles(env, eventId, photoId) };
  const hasLeft = owned?.results.length === 1 || droppedClaim?.meta.changes === 1;
  return hasLeft ? { kind: "left" } : { kind: "not-theirs" };
}

// Null when the photo isn't in the event. Its files can go later, because nobody can reach them once the row is gone.
export async function deletePhotoRow(env: Env, eventId: number, photoId: string): Promise<{ clearFiles: ClearFiles } | null> {
  const results = await env.DB.batch(deleteStatements(env, eventId, photoId, null));
  return isPhotoDeleted(results) ? { clearFiles: () => clearFiles(env, eventId, photoId) } : null;
}

// With an owner, they match nothing once the photo belongs to someone else. The photo's own row goes last.
// The first notes the files for the nightly job that clears old uploads, in case storage fails.
function deleteStatements(env: Env, eventId: number, photoId: string, owner: string | null): D1PreparedStatement[] {
  const photo = "SELECT id FROM photos WHERE id = ?1 AND event_id = ?2 AND (?3 IS NULL OR guest_id = ?3)";
  const statements = [
    `INSERT OR IGNORE INTO pending_uploads (id, event_id, guest_id, content_type, created_at) SELECT id, event_id, '', content_type, 0 FROM photos WHERE id IN (${photo})`,
    `UPDATE events SET cover_photo_id = NULL WHERE id = ?2 AND cover_photo_id IN (${photo})`,
    ...PHOTO_TABLES.map((table) => `DELETE FROM ${table} WHERE photo_id IN (${photo})`),
    `DELETE FROM photos WHERE id IN (${photo})`,
  ];
  return statements.map((sql) => env.DB.prepare(sql).bind(photoId, eventId, owner));
}

function isPhotoDeleted(results: D1Result[]): boolean {
  return (results.at(-1)?.meta.changes ?? 0) > 0;
}

async function clearFiles(env: Env, eventId: number, photoId: string): Promise<void> {
  await env.PHOTOS.delete([`events/${eventId}/${photoId}/original`, `events/${eventId}/${photoId}/thumb`, `events/${eventId}/${photoId}/display`, `events/${eventId}/${photoId}/clip`]);
  await env.DB.prepare("DELETE FROM pending_uploads WHERE id = ?").bind(photoId).run();
}
