import { NameForm, SORTS, type Sort } from "./event-sheets";
import { findEvent, type OpenEvent } from "./core/queries";
import { parseWrapper, renderPage, streamPage } from "./core/layout";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, guestId, guestIdSetCookie } from "./core/event";
import { eventHost, actingName } from "./core/host-session";
import { badRequest, componentHtml, formatEventDate, manifestResponse, notFound } from "./core/html";
import { joinScreen } from "./core/join-screen";
import { loadJoinDetails } from "./join";
import { guestHead, themeColor } from "./wrapper";
import type { Child } from "hono/jsx";
import { challengesStatement, type Challenge } from "./challenges";
import { UNKNOWN_PHOTO_BYTES } from "./zip";
import { hasPaidFeatures } from "./plans";
import { isRevealed, parseReveal, type Reveal } from "./reveal";
import { EventBody, EventShell, type AlbumRow, type PageProps } from "./event-body";
import { Chips } from "./event-header";
import { Tile } from "./event-tile";
import { PAGE_SIZE, PAGE_SIZE_MAX, PHOTO_COLUMNS, VISIBLE_PHOTOS, metaStatement, nextCursor, parseCursor, parseLimit, parseTab, photosStatement, type Cursor, type PageMeta, type PageRow, type Tab } from "./event-grid";

export const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
export const UPLOAD_FAILED_PATH_PATTERN = /^\/e\/([^/]+)\/upload-failed$/;
export const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
export const EVENT_PATH_PATTERN = /^\/e\/([^/]+)(\/name|\/photos)?$/;

async function namePrompt(request: Request, env: Env, event: OpenEvent, value = "", error = "", status = 200): Promise<Response> {
  const details = await loadJoinDetails(env, event, guestId(request, event.share_token) ?? "");
  const form = await componentHtml(<NameForm event={event} value={value} error={error} button="Join" autofocus showPrivacy />);
  return joinScreen({ title: event.name, head: guestHead(event) }, "Your name shows next to the photos you add.", form, details, status);
}

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
async function gridFragment(event: OpenEvent, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit: number): Promise<Response> {
  const [result, metaResult] = await env.DB.batch([
    photosStatement(env, event, name, gid, everyone, sort, by, mine, tab, after, limit),
    metaStatement(env, event, gid, everyone, by, mine, tab),
  ]);
  const photos = result!.results as PageRow[];
  const meta = metaResult!.results[0] as PageMeta;
  return renderPage(
    <>
      <Chips sort={sort} by={by} />
      <div id="grid">
        {photos.map((photo, index) => (
          <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={false} />
        ))}
      </div>
      <div id="grid-end" data-total={meta.total} data-highlights={meta.highlights === 1 ? "1" : "0"} data-cursor={nextCursor(sort, photos, limit)}></div>
    </>,
  );
}

function parseIds(value: string): string[] {
  return value.split(",").filter((id) => id !== "").slice(0, PAGE_SIZE_MAX);
}

// The tiles for photos that just arrived in the browser, so they are built by Tile like every other tile.
async function arrivedTiles(event: OpenEvent, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, ids: string[]): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS} ${VISIBLE_PHOTOS} AND id IN (SELECT value FROM json_each(?7)) ORDER BY created_at DESC, rowid DESC`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, "", 0, JSON.stringify(ids))
    .all<PageRow>();
  return renderPage(
    <div id="grid">
      {result.results.map((photo, index) => (
        <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={false} />
      ))}
    </div>,
  );
}

function eventPage(event: OpenEvent, name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
  const body = eventBody(event, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
  return streamPage((children) => <EventShell event={event}>{children}</EventShell>, body);
}

async function eventBody(event: OpenEvent, name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort, by: string, mine: boolean): Promise<Child> {
  const revealed = isRevealed(reveal);
  const everyone = isHost || revealed;
  const [, faces, uploaders, photos, photoMeta, albums, welcome, challenges, others, pending, zipSize, own] = await env.DB.batch([
    // Records that a guest opened the page in the same round trip; hosts and previews don't count.
    env.DB.prepare("INSERT OR IGNORE INTO guest_opens (event_id, guest_id, opened_at) SELECT ?1, ?2, ?3 WHERE ?4 = 0").bind(event.id, gid, Date.now(), isHost || isPreview ? 1 : 0),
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
      "SELECT welcome_note AS note, welcome_signature AS signature, just_me, invite_only = 0 AND password_hash IS NULL AS shareable, (SELECT COUNT(*) FROM guestbook WHERE event_id = events.id) AS notes, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND ((?1 = 1 AND held = 0) OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))) AS cover FROM events WHERE id = ?3",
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
  const pageRows = photos.results as PageRow[];
  const pageMeta = photoMeta.results[0] as PageMeta;
  const facesRow = faces.results[0] as { enabled: number; opted: number } | undefined;
  const welcomeRow = welcome.results[0] as { note: string | null; signature: string | null; cover: string | null; just_me: number; shareable: number; notes: number } | undefined;
  const othersCount = (others.results[0] as { n: number }).n;
  const hasPendingOthers = (pending.results[0] as { pending: number }).pending === 1;
  const props: PageProps = {
    event,
    name,
    isHost,
    isPreview,
    sort,
    by,
    mine,
    photos: pageRows,
    total: pageMeta.total,
    ownCount: (own!.results[0] as { n: number }).n,
    hasHighlights: pageMeta.highlights === 1,
    cursor: nextCursor(sort, pageRows, PAGE_SIZE),
    albums: albums.results as AlbumRow[],
    challenges: challenges.results as Challenge[],
    uploaders: (uploaders.results as { guest_name: string; n: number }[]).map((u) => ({ name: u.guest_name, count: u.n })),
    eventDate: formatEventDate(event.event_date),
    welcome: { note: welcomeRow?.note ?? null, signature: welcomeRow?.signature ?? null, cover: welcomeRow?.cover ?? null },
    faces: { enabled: facesRow?.enabled === 1, opted: facesRow?.opted === 1 },
    viewOnly: welcomeRow?.just_me === 1 && !isHost,
    guestbook: welcomeRow?.just_me !== 1 && hasPaidFeatures(event.plan),
    guestbookCount: welcomeRow?.notes ?? 0,
    shareable: welcomeRow?.shareable === 1 && welcomeRow.just_me !== 1,
    reveal: revealed ? null : { reveal, othersCount },
    hasPendingOthers,
    download: zipSize!.results[0] as { n: number; bytes: number },
  };
  return <EventBody p={props} />;
}

export async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const start = Date.now();
  const response = await guestEventResponse(request, env, token, isNameSubmit);
  response.headers.set("server-timing", `db;dur=${Date.now() - start}`);
  return response;
}

async function guestEventResponse(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = (await actingName(request, env, event)) ?? "";
    const params = new URL(request.url).searchParams;
    const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
    const by = params.get("by") ?? "";
    const existing = guestId(request, token);
    const gid = existing ?? crypto.randomUUID();
    const isEventHost = (await eventHost(request, env, event)) !== null;
    const isPreview = isEventHost && params.get("preview") === "1";
    const isHost = isEventHost && !isPreview;
    const mine = params.get("mine") === "1";
    const after = parseCursor(params.get("after"));
    const reveal = parseReveal(event);
    const ids = params.get("ids");
    if (params.get("fragment") === "1" && ids !== null) return arrivedTiles(event, name, isHost, env, gid, isHost || isRevealed(reveal), parseIds(ids));
    if (params.get("fragment") === "1") return gridFragment(event, name, isHost, env, gid, isHost || isRevealed(reveal), sort, by, mine, parseTab(params), after, parseLimit(params.get("limit")));
    const page = await eventPage(event, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
    if (!existing && !isPreview) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
    return page;
  }
  const name = String((await request.formData()).get("name") ?? "").trim();
  if (!name) return namePrompt(request, env, event, "", "Please enter your name.", 400);
  if (name.length > GUEST_NAME_MAX) {
    return namePrompt(request, env, event, name, `Your name must be ${GUEST_NAME_MAX} characters or fewer.`, 400);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `/e/${event.share_token}`,
      "set-cookie": `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`,
    },
  });
}

export async function eventManifest(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path, themeColor(parseWrapper(event.wrapper)));
}

export async function reportUploadFailure(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  await env.DB.prepare("INSERT INTO upload_failures (event_id, created_at) VALUES (?, ?)").bind(event.id, Date.now()).run();
  return new Response(null, { status: 204 });
}

export async function setGuestFaces(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(event.id).first();
  if (!enabled) return notFound();
  const gid = guestId(request, token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(event.id, gid, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(event.id, gid);
  await statement.run();
  return new Response(null, { status: 204 });
}
