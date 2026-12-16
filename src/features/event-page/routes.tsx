import { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv, EventPageParts, EventPageViewer } from "../../core/feature";
import { eventGate } from "../../core/access";
import { findEvent, type OpenEvent } from "../../core/queries";
import { guestHead, parseWrapper, renderPage, streamPage, themeColor } from "../../core/layout";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, guestId, guestIdSetCookie } from "../../core/event";
import { eventHost, actingName } from "../../core/host-session";
import { badRequest, componentHtml, formatEventDate, manifestResponse, notFound } from "../../core/html";
import { joinScreen } from "../../core/join-screen";
import { isRevealed, parseReveal, type Reveal } from "../../core/reveal";
import { NameForm } from "./sheets";
import { EventBody, EventShell } from "./views";
import { Chips } from "./header";
import { Tile } from "./tile";
import { PAGE_SIZE, PAGE_SIZE_MAX, SORTS, nextCursor, parseCursor, parseLimit, parseTab, partsCss, type Cursor, type PageProps, type Sort, type Tab } from "./page";
import { hasFacesEnabled, loadArrivedPhotos, loadGridPage, loadJoinDetails, loadPage, recordUploadFailure, saveFaceOptin } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get("/", eventGate(), (c) => withServerTiming(() => showEvent(c.req.raw, c.env, c.var.event, c.var.eventPageParts)));
routes.post("/name", eventGate(), (c) => withServerTiming(() => submitName(c.req.raw, c.env, c.var.event)));
routes.get("/manifest.webmanifest", eventGate({ password: false }), (c) => eventManifest(c.var.event));
routes.post("/faces", eventGate(), (c) => setGuestFaces(c.req.raw, c.env, c.var.event));
routes.post("/upload-failed", eventGate(), (c) => reportUploadFailure(c.env, c.var.event));

async function withServerTiming(respond: () => Promise<Response>): Promise<Response> {
  const start = Date.now();
  const response = await respond();
  response.headers.set("server-timing", `db;dur=${Date.now() - start}`);
  return response;
}

// The page and the name form for a token as sent, outside the gates; test/event-page-round-trips.test.ts counts its D1 round trips.
export async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean, parts: EventPageParts[]): Promise<Response> {
  return withServerTiming(async () => {
    const event = await findEvent(token, env);
    if (!event) return notFound();
    return isNameSubmit ? submitName(request, env, event) : showEvent(request, env, event, parts);
  });
}

async function namePrompt(request: Request, env: Env, event: OpenEvent, value = "", error = "", status = 200): Promise<Response> {
  const details = await loadJoinDetails(env, event, guestId(request, event.share_token) ?? "");
  const form = await componentHtml(<NameForm event={event} value={value} error={error} button="Join" autofocus showPrivacy />);
  return joinScreen({ title: event.name, head: guestHead(event) }, "Your name shows next to the photos you add.", form, details, status);
}

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
async function gridFragment(event: OpenEvent, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit: number): Promise<Response> {
  const { photos, meta } = await loadGridPage(env, event, name, gid, everyone, sort, by, mine, tab, after, limit);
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
  const photos = await loadArrivedPhotos(env, event, name, gid, everyone, ids);
  return renderPage(
    <div id="grid">
      {photos.map((photo, index) => (
        <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={false} />
      ))}
    </div>,
  );
}

function eventPage(event: OpenEvent, parts: EventPageParts[], name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
  const body = eventBody(event, parts, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
  const css = partsCss(parts);
  return streamPage((children) => <EventShell event={event} css={css}>{children}</EventShell>, body);
}

async function eventBody(event: OpenEvent, parts: EventPageParts[], name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort, by: string, mine: boolean): Promise<Child> {
  const revealed = isRevealed(reveal);
  const everyone = isHost || revealed;
  const isCounted = !isHost && !isPreview;
  const viewer: EventPageViewer = { event, isHost, guestId: gid, seesEveryone: everyone, revealed };
  const loads = parts.flatMap((part) => part.load?.(env, viewer) ?? []);
  const data = await loadPage(env, event, name, gid, isCounted, everyone, sort, by, mine, loads.map((load) => load.statement));
  const spots = loads.map((load, index) => {
    const result = data.partResults[index];
    if (!result) throw new Error("D1 batch returned fewer results than statements");
    return load.render(result);
  });
  const welcome = data.welcome;
  const props: PageProps = {
    event,
    name,
    isHost,
    isPreview,
    sort,
    by,
    mine,
    photos: data.photos,
    total: data.meta.total,
    ownCount: data.ownCount,
    hasHighlights: data.meta.highlights === 1,
    cursor: nextCursor(sort, data.photos, PAGE_SIZE),
    albums: data.albums,
    uploaders: data.uploaders.map((u) => ({ name: u.guest_name, count: u.n })),
    eventDate: formatEventDate(event.event_date),
    welcome: { note: welcome?.note ?? null, signature: welcome?.signature ?? null, cover: welcome?.cover ?? null },
    faces: { enabled: data.faces?.enabled === 1, opted: data.faces?.opted === 1 },
    viewOnly: welcome?.just_me === 1 && !isHost,
    shareable: welcome?.shareable === 1 && welcome.just_me !== 1,
    hasHiddenPhotos: !revealed && data.othersCount > 0,
    hasPendingOthers: data.hasPendingOthers,
    download: data.download,
    logos: spots.flatMap((spot) => spot.logo ?? []),
    tabs: spots.flatMap((spot) => spot.tab ?? []),
    strips: spots.flatMap((spot) => spot.strip ?? []),
    sections: parts.map((part) => part.section?.(event, isHost)),
    sheetsAfterYourName: parts.map((part) => part.sheetAfterYourName?.(event)),
  };
  return <EventBody p={props} />;
}

async function showEvent(request: Request, env: Env, event: OpenEvent, parts: EventPageParts[]): Promise<Response> {
  const token = event.share_token;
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
  const page = await eventPage(event, parts, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
  if (!existing && !isPreview) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return page;
}

async function submitName(request: Request, env: Env, event: OpenEvent): Promise<Response> {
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

function eventManifest(event: OpenEvent): Response {
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path, themeColor(parseWrapper(event.wrapper)));
}

async function reportUploadFailure(env: Env, event: OpenEvent): Promise<Response> {
  await recordUploadFailure(env, event.id);
  return new Response(null, { status: 204 });
}

async function setGuestFaces(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  if (!(await hasFacesEnabled(env, event.id))) return notFound();
  const gid = guestId(request, event.share_token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  await saveFaceOptin(env, event.id, gid, optin);
  return new Response(null, { status: 204 });
}
