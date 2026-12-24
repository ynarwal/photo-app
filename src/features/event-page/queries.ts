import { earlyRead } from "../../core/early-reads";
import type { EventRow } from "../../core/event";
import { formatEventDate } from "../../core/html";
import type { JoinDetails } from "../../core/join-screen";
import { LIKE_COUNT_SQL } from "../../core/photos";
import { approvedVisibleSql, gridVisibleSql, isRevealed, loadReveal, othersSharedSql, ownPhotoSql } from "../../core/reveal";
import { UNKNOWN_PHOTO_BYTES } from "../../core/zip";
import { PAGE_SIZE, type AlbumRow, type Cursor, type GridView, type PageMeta, type PageRow, type Sort, type Tab, type Viewer } from "./page";

const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

const IS_OWN = ownPhotoSql("?1");
const IS_VISIBLE = `${gridVisibleSql("?3", "?1")} AND (?4 = '' OR guest_name = ?4) AND (?5 = 0 OR ${IS_OWN})`;
const VISIBLE_PHOTOS = `FROM photos WHERE event_id = ?2 AND ${IS_VISIBLE}`;

const IN_TAB = "(?6 IS NULL OR album_id = ?6) AND (?7 = 0 OR starred_at IS NOT NULL)";

// ?1 to ?5, which every query over VISIBLE_PHOTOS binds first.
function visibleBinds(event: EventRow, viewer: Viewer, view: { by: string; mine: boolean }): (string | number)[] {
  return [viewer.guestId, event.id, viewer.seesEveryone ? 1 : 0, view.by, view.mine ? 1 : 0];
}

function tabBinds(tab: Tab): [number | null, number] {
  return [typeof tab === "number" ? tab : null, tab === "starred" ? 1 : 0];
}

// The total, how many of them are videos, and the highlights flag for a view, without touching likes or comments. Highlights ignore the tab, so its tab stays.
function metaStatement(env: Env, event: EventRow, viewer: Viewer, view: GridView): D1PreparedStatement {
  return env.DB.prepare(`SELECT COALESCE(SUM(${IN_TAB}), 0) AS total, COALESCE(MAX(starred_at IS NOT NULL), 0) AS highlights, COALESCE(SUM(duration_ms IS NOT NULL AND ${IN_TAB}), 0) AS clips ${VISIBLE_PHOTOS}`)
    .bind(...visibleBinds(event, viewer, view), ...tabBinds(view.tab));
}

const AFTER_CURSOR: Record<Sort, string> = {
  newest: "(created_at < ?8 OR (created_at = ?8 AND rowid < ?9))",
  oldest: "(created_at > ?8 OR (created_at = ?8 AND rowid > ?9))",
  liked: `(${LIKE_COUNT_SQL} < ?10 OR (${LIKE_COUNT_SQL} = ?10 AND (created_at < ?8 OR (created_at = ?8 AND rowid < ?9))))`,
};

function cursorBinds(sort: Sort, after: Cursor | null): number[] {
  if (!after) return [];
  return sort === "liked" ? [after.createdAt, after.seq, after.likes] : [after.createdAt, after.seq];
}

// Everything a Tile shows; ?1 is the guest's id.
const PHOTO_COLUMNS = `id, rowid AS seq, guest_name, created_at, album_id, starred_at IS NOT NULL AS starred,
      ${LIKE_COUNT_SQL} AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) AS comments,
      EXISTS (SELECT 1 FROM guest_likes WHERE photo_id = photos.id AND guest_id = ?1) AS liked,
      COALESCE(${IS_OWN}, 0) AS mine, approved = 0 AS pending, width, height, taken_at, content_type, duration_ms, original_bytes`;

export function photosStatement(env: Env, event: EventRow, viewer: Viewer, view: GridView, after: Cursor | null, limit = PAGE_SIZE): D1PreparedStatement {
  const { sort, tab } = view;
  const afterCursor = after ? `AND ${AFTER_CURSOR[sort]}` : "";
  return env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS}
    ${VISIBLE_PHOTOS} AND ${IN_TAB} ${afterCursor} ORDER BY ${SORT_ORDER[sort]} LIMIT ${limit}`,
  )
    .bind(...visibleBinds(event, viewer, view), ...tabBinds(tab), ...cursorBinds(sort, after));
}

export const gridPage = earlyRead(loadGridPage);

async function loadGridPage(env: Env, event: EventRow, viewer: Viewer, view: GridView, after: Cursor | null, limit: number): Promise<{ photos: PageRow[]; meta: PageMeta }> {
  const [result, metaResult] = await env.DB.batch([
    photosStatement(env, event, viewer, view, after, limit),
    metaStatement(env, event, viewer, view),
  ]);
  return { photos: result!.results as PageRow[], meta: metaResult!.results[0] as PageMeta };
}

// The + keeps SQLite on the few ids asked for; without it, it walks every photo in the event.
export async function loadArrivedPhotos(env: Env, event: EventRow, viewer: Viewer, ids: string[]): Promise<PageRow[]> {
  const result = await env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS} FROM photos WHERE id IN (SELECT value FROM json_each(?6)) AND +event_id = ?2 AND ${IS_VISIBLE} ORDER BY created_at DESC, rowid DESC`,
  )
    .bind(...visibleBinds(event, viewer, { by: "", mine: false }), JSON.stringify(ids))
    .all<PageRow>();
  return result.results;
}

export type WelcomeRow = { note: string | null; signature: string | null; cover: string | null; just_me: number; shareable: number };

// Everything on the guest page besides the event itself, read in one round trip.
export type PageData = {
  photos: PageRow[];
  meta: PageMeta;
  welcome: WelcomeRow | undefined;
  uploaders: { guest_name: string; n: number }[];
  albums: AlbumRow[];
  hasOthersPhotos: boolean;
  hasPendingOthers: boolean;
  download: { n: number; bytes: number; clips: number };
  ownCount: number;
  partResults: D1Result[];
};

// Also records that a guest opened the page; hosts and previews don't count.
export async function loadPage(env: Env, event: EventRow, viewer: Viewer, view: GridView, isCounted: boolean, partStatements: D1PreparedStatement[]): Promise<PageData> {
  const { guestId: gid, seesEveryone: everyone } = viewer;
  const [, uploaders, photos, photoMeta, albums, welcome, others, pending, zipSize, own, ...partResults] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO guest_opens (event_id, guest_id, opened_at) SELECT ?1, ?2, ?3 WHERE ?4 = 0").bind(event.id, gid, Date.now(), isCounted ? 0 : 1),
    env.DB.prepare(
      `SELECT guest_name, COUNT(*) AS n FROM photos WHERE event_id = ?1 AND ${gridVisibleSql("?2", "?3")} GROUP BY guest_name ORDER BY guest_name`,
    ).bind(event.id, everyone ? 1 : 0, gid),
    photosStatement(env, event, viewer, view, null),
    metaStatement(env, event, viewer, view),
    env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id),
    env.DB.prepare(
      `SELECT welcome_note AS note, welcome_signature AS signature, just_me, invite_only = 0 AND password_hash IS NULL AS shareable, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND ${approvedVisibleSql("?1", "?2")}) AS cover FROM events WHERE id = ?3`,
    ).bind(everyone ? 1 : 0, gid, event.id),
    env.DB.prepare(`SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND ${othersSharedSql("?2")}) AS others`).bind(event.id, gid),
    env.DB.prepare("SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND approved = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)) AS pending").bind(event.id, gid),
    env.DB.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(original_bytes, ?4)), 0) AS bytes, COUNT(duration_ms) AS clips FROM photos WHERE event_id = ?1 AND awaiting_original = 0 AND ${approvedVisibleSql("?2", "?3")}`,
    ).bind(event.id, everyone ? 1 : 0, gid, UNKNOWN_PHOTO_BYTES),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM (SELECT id FROM photos WHERE event_id = ?1 AND guest_id = ?2
        UNION SELECT photos.id FROM photo_uploaders JOIN photos ON photos.id = photo_uploaders.photo_id WHERE photo_uploaders.guest_id = ?2 AND photos.event_id = ?1)`,
    ).bind(event.id, gid),
    ...partStatements,
  ]);
  if (!uploaders || !photos || !photoMeta || !albums || !welcome || !others || !pending) {
    throw new Error("D1 batch returned fewer results than statements");
  }
  return {
    photos: photos.results as PageRow[],
    meta: photoMeta.results[0] as PageMeta,
    welcome: welcome.results[0] as WelcomeRow | undefined,
    uploaders: uploaders.results as { guest_name: string; n: number }[],
    albums: albums.results as AlbumRow[],
    hasOthersPhotos: (others.results[0] as { others: number }).others === 1,
    hasPendingOthers: (pending.results[0] as { pending: number }).pending === 1,
    download: zipSize!.results[0] as { n: number; bytes: number; clips: number },
    ownCount: (own!.results[0] as { n: number }).n,
    partResults,
  };
}

// The guest's own photos always count; everyone's only once revealed.
export async function loadJoinDetails(env: Env, event: EventRow, guestId: string): Promise<JoinDetails> {
  const everyone = isRevealed(await loadReveal(env, event.id));
  const row = await env.DB.prepare(
    `SELECT welcome_note AS note,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND ${gridVisibleSql("?1", "?2")}) AS photos,
      (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND ${approvedVisibleSql("?1", "?2")}) AS cover
    FROM events WHERE id = ?3`,
  )
    .bind(everyone ? 1 : 0, guestId, event.id)
    .first<{ photos: number; cover: string | null; note: string | null }>();
  const cover = row?.cover ? `/e/${event.share_token}/photos/${row.cover}/display` : null;
  return { date: formatEventDate(event.event_date), photos: row?.photos ?? 0, cover, note: row?.note ?? null };
}

export async function recordUploadFailure(env: Env, eventId: number): Promise<void> {
  await env.DB.prepare("INSERT INTO upload_failures (event_id, created_at) VALUES (?, ?)").bind(eventId, Date.now()).run();
}
