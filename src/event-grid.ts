import type { Sort } from "./event-sheets";
import type { EventRow } from "./core/event";

export type PhotoRow = { pending: number; id: string; seq?: number; guest_name: string; created_at: number; taken_at?: number | null; content_type?: string; album_id: number | null; likes: number; comments: number; liked: number; mine: number; starred: number; width?: number | null; height?: number | null };

const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

export const PAGE_SIZE = 120;
export const PAGE_SIZE_MAX = 600;

export type PageRow = PhotoRow;
export type PageMeta = { total: number; highlights: number };

const IS_OWN = "(guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
export const VISIBLE_PHOTOS = `FROM photos WHERE event_id = ?3 AND ((approved = 1 AND held = 0 AND ?4 = 1) OR ${IS_OWN}) AND (?5 = '' OR guest_name = ?5) AND (?6 = 0 OR ${IS_OWN})`;

// The tab whose photos the grid holds: an album's id, Highlights, or null for every photo.
export type Tab = number | "starred" | null;

const IN_TAB = "(?7 IS NULL OR album_id = ?7) AND (?8 = 0 OR starred_at IS NOT NULL)";

function tabBinds(tab: Tab): [number | null, number] {
  return [typeof tab === "number" ? tab : null, tab === "starred" ? 1 : 0];
}

// The total and highlights flag for a view, without touching likes or comments. Highlights ignore the tab, so its tab stays.
export function metaStatement(env: Env, event: EventRow, gid: string, everyone: boolean, by: string, mine: boolean, tab: Tab): D1PreparedStatement {
  return env.DB.prepare(`SELECT COALESCE(SUM(${IN_TAB}), 0) AS total, COALESCE(MAX(starred_at IS NOT NULL), 0) AS highlights ${VISIBLE_PHOTOS}`)
    .bind("", gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, ...tabBinds(tab));
}

// The sort key of the last photo a guest was shown; the next page starts after it.
export type Cursor = { createdAt: number; seq: number; likes: number };

const LIKE_COUNT = "(SELECT COUNT(*) FROM likes WHERE photo_id = photos.id)";

const AFTER_CURSOR: Record<Sort, string> = {
  newest: "(created_at < ?9 OR (created_at = ?9 AND rowid < ?10))",
  oldest: "(created_at > ?9 OR (created_at = ?9 AND rowid > ?10))",
  liked: `(${LIKE_COUNT} < ?11 OR (${LIKE_COUNT} = ?11 AND (created_at < ?9 OR (created_at = ?9 AND rowid < ?10))))`,
};

export function parseTab(params: URLSearchParams): Tab {
  if (params.get("starred") === "1") return "starred";
  const album = params.get("album");
  const isId = album !== null && /^[0-9]{1,15}$/.test(album);
  return isId ? Number(album) : null;
}

export function parseCursor(value: string | null): Cursor | null {
  const parts = (value ?? "").split(",").map(Number);
  const isValid = parts.length === 3 && parts.every((n) => Number.isSafeInteger(n));
  if (!isValid) return null;
  return { createdAt: parts[0]!, seq: parts[1]!, likes: parts[2]! };
}

function cursorBinds(sort: Sort, after: Cursor | null): number[] {
  if (!after) return [];
  return sort === "liked" ? [after.createdAt, after.seq, after.likes] : [after.createdAt, after.seq];
}

export function parseLimit(value: string | null): number {
  const n = Number(value);
  const isValid = Number.isInteger(n) && n >= 1;
  return isValid ? Math.min(n, PAGE_SIZE_MAX) : PAGE_SIZE;
}

export function nextCursor(sort: Sort, rows: PageRow[], limit: number): string {
  const last = rows[rows.length - 1];
  if (!last || rows.length < limit) return "";
  return [last.created_at, last.seq ?? 0, sort === "liked" ? last.likes : 0].join(",");
}

// Everything a Tile shows; ?1 is the guest's name and ?2 their guest id.
export const PHOTO_COLUMNS = `id, rowid AS seq, guest_name, created_at, album_id, starred_at IS NOT NULL AS starred,
      ${LIKE_COUNT} AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) AS comments,
      EXISTS (SELECT 1 FROM likes WHERE photo_id = photos.id AND guest_name = ?1) AS liked,
      COALESCE(${IS_OWN}, 0) AS mine, approved = 0 AS pending, width, height, taken_at, content_type`;

export function photosStatement(env: Env, event: EventRow, name: string, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit = PAGE_SIZE): D1PreparedStatement {
  const afterCursor = after ? `AND ${AFTER_CURSOR[sort]}` : "";
  return env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS}
    ${VISIBLE_PHOTOS} AND ${IN_TAB} ${afterCursor} ORDER BY ${SORT_ORDER[sort]} LIMIT ${limit}`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, ...tabBinds(tab), ...cursorBinds(sort, after));
}
