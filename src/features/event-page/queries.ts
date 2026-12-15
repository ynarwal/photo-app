import type { EventRow } from "../../core/event";
import { formatEventDate } from "../../core/html";
import type { JoinDetails } from "../../core/join-screen";
import { challengesStatement, type Challenge } from "../challenges";
import { isRevealed, loadReveal } from "../../core/reveal";
import { UNKNOWN_PHOTO_BYTES } from "../../core/zip";
import { PAGE_SIZE, type AlbumRow, type Cursor, type PageMeta, type PageRow, type Sort, type Tab } from "./page";

const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

const IS_OWN = "(guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
const VISIBLE_PHOTOS = `FROM photos WHERE event_id = ?3 AND ((approved = 1 AND held = 0 AND ?4 = 1) OR ${IS_OWN}) AND (?5 = '' OR guest_name = ?5) AND (?6 = 0 OR ${IS_OWN})`;

const IN_TAB = "(?7 IS NULL OR album_id = ?7) AND (?8 = 0 OR starred_at IS NOT NULL)";

function tabBinds(tab: Tab): [number | null, number] {
  return [typeof tab === "number" ? tab : null, tab === "starred" ? 1 : 0];
}

// The total and highlights flag for a view, without touching likes or comments. Highlights ignore the tab, so its tab stays.
function metaStatement(env: Env, event: EventRow, gid: string, everyone: boolean, by: string, mine: boolean, tab: Tab): D1PreparedStatement {
  return env.DB.prepare(`SELECT COALESCE(SUM(${IN_TAB}), 0) AS total, COALESCE(MAX(starred_at IS NOT NULL), 0) AS highlights ${VISIBLE_PHOTOS}`)
    .bind("", gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, ...tabBinds(tab));
}

const LIKE_COUNT = "(SELECT COUNT(*) FROM likes WHERE photo_id = photos.id)";

const AFTER_CURSOR: Record<Sort, string> = {
  newest: "(created_at < ?9 OR (created_at = ?9 AND rowid < ?10))",
  oldest: "(created_at > ?9 OR (created_at = ?9 AND rowid > ?10))",
  liked: `(${LIKE_COUNT} < ?11 OR (${LIKE_COUNT} = ?11 AND (created_at < ?9 OR (created_at = ?9 AND rowid < ?10))))`,
};

function cursorBinds(sort: Sort, after: Cursor | null): number[] {
  if (!after) return [];
  return sort === "liked" ? [after.createdAt, after.seq, after.likes] : [after.createdAt, after.seq];
}

// Everything a Tile shows; ?1 is the guest's name and ?2 their guest id.
const PHOTO_COLUMNS = `id, rowid AS seq, guest_name, created_at, album_id, starred_at IS NOT NULL AS starred,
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

export async function loadGridPage(env: Env, event: EventRow, name: string, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit: number): Promise<{ photos: PageRow[]; meta: PageMeta }> {
  const [result, metaResult] = await env.DB.batch([
    photosStatement(env, event, name, gid, everyone, sort, by, mine, tab, after, limit),
    metaStatement(env, event, gid, everyone, by, mine, tab),
  ]);
  return { photos: result!.results as PageRow[], meta: metaResult!.results[0] as PageMeta };
}

export async function loadArrivedPhotos(env: Env, event: EventRow, name: string, gid: string, everyone: boolean, ids: string[]): Promise<PageRow[]> {
  const result = await env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS} ${VISIBLE_PHOTOS} AND id IN (SELECT value FROM json_each(?7)) ORDER BY created_at DESC, rowid DESC`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, "", 0, JSON.stringify(ids))
    .all<PageRow>();
  return result.results;
}

export type WelcomeRow = { note: string | null; signature: string | null; cover: string | null; logo: string | null; just_me: number; shareable: number; notes: number };

// Everything on the guest page besides the event itself, read in one round trip.
export type PageData = {
  photos: PageRow[];
  meta: PageMeta;
  faces: { enabled: number; opted: number } | undefined;
  welcome: WelcomeRow | undefined;
  uploaders: { guest_name: string; n: number }[];
  albums: AlbumRow[];
  challenges: Challenge[];
  othersCount: number;
  hasPendingOthers: boolean;
  download: { n: number; bytes: number };
  ownCount: number;
};

// Also records that a guest opened the page; hosts and previews don't count.
export async function loadPage(env: Env, event: EventRow, name: string, gid: string, isCounted: boolean, everyone: boolean, sort: Sort, by: string, mine: boolean): Promise<PageData> {
  const [, faces, uploaders, photos, photoMeta, albums, welcome, challenges, others, pending, zipSize, own] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO guest_opens (event_id, guest_id, opened_at) SELECT ?1, ?2, ?3 WHERE ?4 = 0").bind(event.id, gid, Date.now(), isCounted ? 0 : 1),
    env.DB.prepare(
      "SELECT faces_enabled AS enabled, EXISTS (SELECT 1 FROM face_optins WHERE event_id = events.id AND guest_id = ?) AS opted FROM events WHERE id = ?",
    ).bind(gid, event.id),
    env.DB.prepare(
      "SELECT guest_name, COUNT(*) AS n FROM photos WHERE event_id = ?1 AND ((approved = 1 AND held = 0 AND ?2 = 1) OR guest_id = ?3 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?3)) GROUP BY guest_name ORDER BY guest_name",
    ).bind(event.id, everyone ? 1 : 0, gid),
    photosStatement(env, event, name, gid, everyone, sort, by, mine, null, null),
    metaStatement(env, event, gid, everyone, by, mine, null),
    env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id),
    env.DB.prepare(
      "SELECT welcome_note AS note, welcome_signature AS signature, logo, just_me, invite_only = 0 AND password_hash IS NULL AS shareable, (SELECT COUNT(*) FROM guestbook WHERE event_id = events.id) AS notes, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND ((?1 = 1 AND held = 0) OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))) AS cover FROM events WHERE id = ?3",
    ).bind(everyone ? 1 : 0, gid, event.id),
    challengesStatement(env, event.id, gid, everyone),
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 AND held = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)").bind(event.id, gid),
    env.DB.prepare("SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND approved = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)) AS pending").bind(event.id, gid),
    env.DB.prepare(
      "SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(original_bytes, ?4)), 0) AS bytes FROM photos WHERE event_id = ?1 AND approved = 1 AND ((?2 = 1 AND held = 0) OR guest_id = ?3 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?3))",
    ).bind(event.id, everyone ? 1 : 0, gid, UNKNOWN_PHOTO_BYTES),
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))").bind(event.id, gid),
  ]);
  if (!faces || !uploaders || !photos || !photoMeta || !albums || !welcome || !challenges || !others || !pending) {
    throw new Error("D1 batch returned fewer results than statements");
  }
  return {
    photos: photos.results as PageRow[],
    meta: photoMeta.results[0] as PageMeta,
    faces: faces.results[0] as { enabled: number; opted: number } | undefined,
    welcome: welcome.results[0] as WelcomeRow | undefined,
    uploaders: uploaders.results as { guest_name: string; n: number }[],
    albums: albums.results as AlbumRow[],
    challenges: challenges.results as Challenge[],
    othersCount: (others.results[0] as { n: number }).n,
    hasPendingOthers: (pending.results[0] as { pending: number }).pending === 1,
    download: zipSize!.results[0] as { n: number; bytes: number },
    ownCount: (own!.results[0] as { n: number }).n,
  };
}

// The guest's own photos always count; everyone's only once revealed.
export async function loadJoinDetails(env: Env, event: EventRow, guestId: string): Promise<JoinDetails> {
  const everyone = isRevealed(await loadReveal(env, event.id));
  const isVisible = "((approved = 1 AND held = 0 AND ?1 = 1) OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
  const row = await env.DB.prepare(
    `SELECT welcome_note AS note,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND ${isVisible}) AS photos,
      (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND ${isVisible}) AS cover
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

export async function hasFacesEnabled(env: Env, eventId: number): Promise<boolean> {
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(eventId).first();
  return enabled !== null;
}

export async function saveFaceOptin(env: Env, eventId: number, guestId: string, optin: boolean): Promise<void> {
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(eventId, guestId, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(eventId, guestId);
  await statement.run();
}
