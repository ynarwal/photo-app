import type { AlbumsRow, PhotosRow } from "../../core/db-rows.generated";

export type FeedPhoto = Pick<PhotosRow, "id" | "guest_name" | "album_id" | "created_at" | "taken_at" | "starred_at" | "width" | "height">;
type Anchor = Pick<PhotosRow, "created_at"> & { row: number };
type Album = Pick<AlbumsRow, "id" | "name">;

export async function findAnchor(env: Env, eventId: number, photoId: string): Promise<Anchor | null> {
  if (photoId === "") return null;
  return env.DB.prepare("SELECT created_at, rowid AS row FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId).first<Anchor>();
}

type Viewer = { guestId: string | null; seesEveryone: boolean };

export async function loadFeed(env: Env, eventId: number, viewer: Viewer, anchor: Anchor | null): Promise<FeedPhoto[]> {
  const rows = await env.DB.prepare("SELECT id, guest_name, album_id, created_at, taken_at, starred_at, width, height FROM photos WHERE event_id = ? AND approved = 1 AND ((? = 1 AND held = 0) OR guest_id = ? OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?)) AND (? = 0 OR (created_at, rowid) > (?, ?)) ORDER BY created_at, rowid")
    .bind(eventId, viewer.seesEveryone ? 1 : 0, viewer.guestId, viewer.guestId, anchor ? 1 : 0, anchor?.created_at ?? 0, anchor?.row ?? 0)
    .all<FeedPhoto>();
  return rows.results;
}

export async function loadLogo(env: Env, eventId: number): Promise<string | null> {
  const row = await env.DB.prepare("SELECT logo FROM events WHERE id = ?").bind(eventId).first();
  return typeof row?.logo === "string" ? row.logo : null;
}

export async function loadAlbums(env: Env, eventId: number): Promise<Album[]> {
  const albums = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(eventId).all<Album>();
  return albums.results;
}
