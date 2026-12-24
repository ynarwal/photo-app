import { earlyRead } from "../../core/early-reads";
import type { AlbumsRow, PhotosRow } from "../../core/db-rows.generated";
import { approvedVisibleSql } from "../../core/reveal";

export type FeedPhoto = Pick<PhotosRow, "id" | "guest_name" | "album_id" | "created_at" | "taken_at" | "starred_at" | "width" | "height" | "duration_ms">;
type Anchor = Pick<PhotosRow, "created_at"> & { row: number };
type Album = Pick<AlbumsRow, "id" | "name">;

async function findAnchor(env: Env, eventId: number, photoId: string): Promise<Anchor | null> {
  if (photoId === "") return null;
  return env.DB.prepare("SELECT created_at, rowid AS row FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId).first<Anchor>();
}

export type Viewer = { guestId: string | null; seesEveryone: boolean };

async function loadFeed(env: Env, eventId: number, viewer: Viewer, anchor: Anchor | null): Promise<FeedPhoto[]> {
  const rows = await env.DB.prepare(`SELECT id, guest_name, album_id, created_at, taken_at, starred_at, width, height, duration_ms FROM photos WHERE event_id = ?1 AND ${approvedVisibleSql("?2", "?3")} AND (created_at, rowid) > (?4, ?5) ORDER BY created_at, rowid`)
    .bind(eventId, viewer.seesEveryone ? 1 : 0, viewer.guestId, anchor?.created_at ?? 0, anchor?.row ?? 0)
    .all<FeedPhoto>();
  return rows.results;
}

export const albums = earlyRead(loadAlbums);

async function loadAlbums(env: Env, eventId: number): Promise<Album[]> {
  const albums = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(eventId).all<Album>();
  return albums.results;
}

export type Feed = { anchor: Anchor | null; photos: FeedPhoto[] };

export const feed = earlyRead(async (env: Env, eventId: number, viewer: Viewer, afterId: string): Promise<Feed> => {
  const anchor = await findAnchor(env, eventId, afterId);
  return { anchor, photos: await loadFeed(env, eventId, viewer, anchor) };
});
