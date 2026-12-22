import { LIKE_COUNT_SQL } from "../../core/photos";
import { gridVisibleSql } from "../../core/reveal";
import { shelfOf, toAlbumName, toPrint, type Shelf } from "./shelf";

export type ShelfViewer = { guestId: string | null; seesEveryone: boolean };

// Every card counts and shows only what the grid would show this viewer: three prints for an album, one for a person.
export async function loadShelf(env: Env, eventId: number, viewer: ShelfViewer, hasLikes: boolean): Promise<Shelf> {
  const [names, prints] = await env.DB.batch([
    env.DB.prepare("SELECT id, name, challenge_position IS NOT NULL AS is_challenge FROM albums WHERE event_id = ? ORDER BY id").bind(eventId),
    env.DB.prepare(
      `WITH shown AS MATERIALIZED (
        SELECT id, album_id, guest_name, starred_at, created_at, CASE WHEN ?4 = 1 THEN ${LIKE_COUNT_SQL} ELSE 0 END AS likes
        FROM photos WHERE event_id = ?1 AND ${gridVisibleSql("?2", "?3")}
      ),
      filed AS (
        SELECT 'album' AS kind, CAST(album_id AS TEXT) AS ref, id, likes, created_at FROM shown WHERE album_id IS NOT NULL
        UNION ALL SELECT 'highlights', '', id, likes, created_at FROM shown WHERE starred_at IS NOT NULL
        UNION ALL SELECT 'liked', '', id, likes, created_at FROM shown WHERE likes > 0
        UNION ALL SELECT 'person', guest_name, id, likes, created_at FROM shown
      ),
      ranked AS (
        SELECT kind, ref, id, COUNT(*) OVER (PARTITION BY kind, ref) AS photos,
          ROW_NUMBER() OVER (PARTITION BY kind, ref ORDER BY likes DESC, created_at DESC, id) AS place
        FROM filed
      )
      SELECT kind, ref, photos, id AS photo_id FROM ranked WHERE place <= CASE kind WHEN 'person' THEN 1 ELSE 3 END ORDER BY kind, ref, place`,
    ).bind(eventId, viewer.seesEveryone ? 1 : 0, viewer.guestId, hasLikes ? 1 : 0),
  ]);
  if (!names || !prints) throw new Error("D1 batch returned fewer results than statements");
  return shelfOf(names.results.map(toAlbumName), prints.results.map(toPrint));
}
