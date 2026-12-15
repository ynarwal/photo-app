import type { AlbumsRow, CommentsRow, LikesRow, PhotosRow } from "../../core/db-rows.generated";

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

export async function albumExists(env: Env, eventId: number, albumId: number): Promise<boolean> {
  const found = await env.DB.prepare("SELECT id FROM albums WHERE id = ? AND event_id = ?").bind(albumId, eventId).first();
  return found !== null;
}

export async function photoExists(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const photo = await env.DB.prepare("SELECT id FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId).first();
  return photo !== null;
}

export async function savePhotoAlbum(env: Env, eventId: number, photoId: string, albumId: number | null): Promise<void> {
  await env.DB.prepare("UPDATE photos SET album_id = ? WHERE id = ? AND event_id = ?").bind(albumId, photoId, eventId).run();
}

export async function saveLike(env: Env, photoId: string, guestName: string, liked: boolean): Promise<number> {
  const change = liked
    ? env.DB.prepare("INSERT OR IGNORE INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, ?)").bind(photoId, guestName, Date.now())
    : env.DB.prepare("DELETE FROM likes WHERE photo_id = ? AND guest_name = ?").bind(photoId, guestName);
  const [, count] = await env.DB.batch<{ n: number }>([
    change,
    env.DB.prepare("SELECT COUNT(*) AS n FROM likes WHERE photo_id = ?").bind(photoId),
  ]);
  return count!.results[0]!.n;
}

export async function loadLikers(env: Env, photoId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT guest_name FROM likes WHERE photo_id = ? ORDER BY created_at DESC, rowid DESC")
    .bind(photoId)
    .all<Pick<LikesRow, "guest_name">>();
  return rows.results.map((row) => row.guest_name);
}

export async function isOwnPhoto(env: Env, photoId: string, guestId: string): Promise<boolean> {
  const own = await env.DB.prepare(
    "SELECT 1 AS ok FROM photos WHERE id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))",
  )
    .bind(photoId, guestId)
    .first();
  return own !== null;
}

export async function saveReport(env: Env, photoId: string, guestId: string): Promise<void> {
  await env.DB.prepare("INSERT OR IGNORE INTO photo_reports (photo_id, guest_id, created_at) VALUES (?, ?, ?)")
    .bind(photoId, guestId, Date.now())
    .run();
}

export async function saveStar(env: Env, eventId: number, photoId: string, starredAt: number | null): Promise<boolean> {
  const changed = await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ? AND event_id = ?")
    .bind(starredAt, photoId, eventId)
    .run();
  return changed.meta.changes !== 0;
}

export async function saveCover(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const changed = await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ? AND EXISTS (SELECT 1 FROM photos WHERE id = ? AND event_id = ? AND approved = 1 AND held = 0)")
    .bind(photoId, eventId, photoId, eventId)
    .run();
  return changed.meta.changes !== 0;
}

export async function loadComments(env: Env, photoId: string): Promise<Record<string, unknown>[]> {
  const rows = await env.DB.prepare("SELECT id, guest_name, body, created_at FROM comments WHERE photo_id = ? ORDER BY id").bind(photoId).all();
  return rows.results;
}

export async function saveComment(env: Env, photoId: string, guestName: string, body: string, createdAt: number): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(photoId, guestName, body, createdAt)
    .first<Pick<CommentsRow, "id">>();
  return row!.id;
}

export async function deleteComment(env: Env, eventId: number, photoId: string, commentId: number): Promise<boolean> {
  const deleted = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = ?)")
    .bind(commentId, photoId, eventId)
    .run();
  return deleted.meta.changes !== 0;
}

export async function loadPhotoIdsBy(env: Env, eventId: number, guestName: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND guest_name = ?").bind(eventId, guestName).all<Pick<PhotosRow, "id">>();
  return rows.results.map((row) => row.id);
}

export async function isFirstUploader(env: Env, eventId: number, photoId: string, guestId: string): Promise<boolean> {
  const first = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND guest_id = ?")
    .bind(photoId, eventId, guestId)
    .first();
  return first !== null;
}

// A co-uploader only drops their own claim; the first uploader's photo stays.
export async function dropUploaderClaim(env: Env, eventId: number, photoId: string, guestId: string): Promise<boolean> {
  const dropped = await env.DB.prepare(
    "DELETE FROM photo_uploaders WHERE guest_id = ?1 AND photo_id IN (SELECT id FROM photos WHERE id = ?2 AND event_id = ?3)",
  )
    .bind(guestId, photoId, eventId)
    .run();
  return dropped.meta.changes !== 0;
}

export async function deletePhotoAndFiles(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const [, , , , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(eventId, photoId),
    env.DB.prepare("DELETE FROM photo_reports WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(photoId, eventId),
    env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(photoId, eventId),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(photoId, eventId),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(photoId, eventId),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId),
  ]);
  if (deleted!.meta.changes === 0) return false;
  await env.PHOTOS.delete([`events/${eventId}/${photoId}/original`, `events/${eventId}/${photoId}/thumb`, `events/${eventId}/${photoId}/display`]);
  return true;
}
