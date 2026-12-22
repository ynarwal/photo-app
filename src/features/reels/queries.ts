import type { PhotosRow } from "../../core/db-rows.generated";
import type { EventRow } from "../../core/event";
import { LIKE_COUNT_SQL } from "../../core/photos";
import { gridVisibleSql, ownPhotoSql } from "../../core/reveal";

export type Point = { createdAt: number; seq: number };
// Where a page of clips sits: around one clip, or right after or before the end of another page. Newest clips come first.
export type PagePlace = { kind: "at"; id: string } | { kind: "older" | "newer"; than: Point };
export type Viewer = { guestId: string; seesEveryone: boolean };

export type Reel = Pick<PhotosRow, "id" | "guest_name" | "created_at" | "taken_at" | "content_type" | "width" | "height" | "original_bytes"> & {
  duration_ms: number;
  seq: number;
  likes: number;
  comments: number;
  liked: boolean;
  mine: boolean;
  pending: boolean;
};
// `before` is how many clips are newer than the first one here.
export type ReelPage = { reels: Reel[]; before: number; total: number };

const PAGE_SIZE = 20;
const NEWER_THAN_TAPPED = 10;
const PAGE_SHAPE = {
  at: { lead: NEWER_THAN_TAPPED, count: NEWER_THAN_TAPPED + PAGE_SIZE },
  older: { lead: 0, count: PAGE_SIZE },
  newer: { lead: PAGE_SIZE, count: PAGE_SIZE },
};

function parseReel(row: Record<string, unknown>): Reel {
  const { id, guest_name, created_at, duration_ms, content_type, seq, likes, comments } = row;
  const hasWords = typeof id === "string" && typeof guest_name === "string" && typeof content_type === "string";
  const hasCounts = typeof likes === "number" && typeof comments === "number";
  const hasTimes = typeof created_at === "number" && typeof duration_ms === "number" && typeof seq === "number";
  if (!hasWords || !hasCounts || !hasTimes) throw new Error("A clip has a column of the wrong type");
  const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null);
  return {
    id, guest_name, created_at, duration_ms, content_type, seq, likes, comments,
    taken_at: numberOrNull(row.taken_at),
    width: numberOrNull(row.width),
    height: numberOrNull(row.height),
    original_bytes: numberOrNull(row.original_bytes),
    liked: row.liked === 1,
    mine: row.mine === 1,
    pending: row.pending === 1,
  };
}

export async function loadReels(env: Env, event: EventRow, viewer: Viewer, place: PagePlace): Promise<ReelPage> {
  const { lead, count } = PAGE_SHAPE[place.kind];
  const than = place.kind === "at" ? { createdAt: 0, seq: 0 } : place.than;
  const { results } = await env.DB.prepare(
    `WITH shown AS (
      SELECT rowid AS seq, id AS clip_id, created_at AS added_at,
        ROW_NUMBER() OVER (ORDER BY created_at DESC, rowid DESC) - 1 AS place, COUNT(*) OVER () AS total
      FROM photos WHERE event_id = ?2 AND duration_ms IS NOT NULL AND ${gridVisibleSql("?3", "?1")}
    ), start AS (
      SELECT CASE ?4
        WHEN 'at' THEN COALESCE((SELECT place FROM shown WHERE clip_id = ?5), 0)
        WHEN 'older' THEN (SELECT COUNT(*) FROM shown WHERE (added_at, seq) >= (?6, ?7))
        ELSE (SELECT COUNT(*) FROM shown WHERE (added_at, seq) > (?6, ?7))
      END - ?8 AS place
    )
    SELECT id, seq, guest_name, created_at, taken_at, duration_ms, content_type, width, height, original_bytes, shown.place, total,
      ${LIKE_COUNT_SQL} AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) AS comments,
      EXISTS (SELECT 1 FROM guest_likes WHERE photo_id = photos.id AND guest_id = ?1) AS liked,
      COALESCE(${ownPhotoSql("?1")}, 0) AS mine, approved = 0 AS pending
    FROM start JOIN shown ON shown.place >= start.place AND shown.place < start.place + ?9 JOIN photos ON photos.rowid = shown.seq
    ORDER BY shown.place`,
  )
    .bind(viewer.guestId, event.id, viewer.seesEveryone ? 1 : 0, place.kind, place.kind === "at" ? place.id : "", than.createdAt, than.seq, lead, count)
    .all();
  const [first] = results;
  return { reels: results.map(parseReel), before: Number(first?.place ?? 0), total: Number(first?.total ?? 0) };
}

export function hasClipsStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ? AND duration_ms IS NOT NULL) AS has_clips").bind(eventId);
}

export function hasClips(result: D1Result): boolean {
  const [row] = result.results;
  return typeof row === "object" && row !== null && "has_clips" in row && row.has_clips === 1;
}
