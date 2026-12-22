import { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv, EventPageParts, EventPageSpots, EventPageViewer } from "../../core/feature";
import { eventGate } from "../../core/access";
import { findEvent, type OpenEvent } from "../../core/queries";
import { guestHead, guestIcon, guestTitle, parseWrapper, renderPage, streamPage, themeColor } from "../../core/layout";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, eventGuestId, eventGuestIdSetCookie, guestId, guestIdSetCookie, hasPaidFeatures, reactionsOf } from "../../core/event";
import { eventHost, actingName } from "../../core/host-session";
import { componentHtml, formatEventDate, manifestResponse, notFound } from "../../core/html";
import { joinScreen } from "../../core/join-screen";
import { isRevealed, parseReveal } from "../../core/reveal";
import { themeBarColours } from "../../core/theme-css";
import { directStorage } from "../photo-files";
import { asksForLocation } from "../photo-map";
import { NameForm } from "./sheets";
import { EventBody, EventShell } from "./views";
import { Chips, CompanyLogo } from "./header";
import { Tile } from "./tile";
import { PAGE_SIZE, PAGE_SIZE_MAX, nextCursor, parseCursor, parseLimit, parseSort, parseTab, partsCss, type Cursor, type GridView, type PageProps, type Viewer } from "./page";
import { loadArrivedPhotos, loadGridPage, loadJoinDetails, loadPage, recordUploadFailure } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get("/", eventGate(), (c) => withServerTiming(() => showEvent(c.req.raw, c.env, c.var.event, c.var.eventPageParts)));
routes.post("/name", eventGate(), (c) => withServerTiming(() => submitName(c.req.raw, c.env, c.var.event)));
routes.get("/manifest.webmanifest", eventGate({ password: false }), (c) => eventManifest(c.var.event));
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
  return joinScreen({ title: guestTitle(event, event.site_theme), head: guestHead(event, event.site_theme), icon: guestIcon(event.site_theme) }, "Your name shows next to the photos you add.", form, details, status);
}

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
async function gridFragment(env: Env, event: OpenEvent, isHost: boolean, viewer: Viewer, view: GridView, after: Cursor | null, limit: number): Promise<Response> {
  const { photos, meta } = await loadGridPage(env, event, viewer, view, after, limit);
  return renderPage(
    <>
      <Chips sort={view.sort} by={view.by} />
      <div id="grid">
        {photos.map((photo, index) => (
          <Tile event={event} photo={photo} isHost={isHost} hasLikes={event.likes_enabled === 1} index={index} />
        ))}
      </div>
      <div id="grid-end" data-sort={view.sort} data-total={meta.total} data-highlights={meta.highlights === 1 ? "1" : "0"} data-clips={meta.clips} data-cursor={nextCursor(view.sort, photos, limit)}></div>
    </>,
  );
}

function parseIds(value: string): string[] {
  return value.split(",").filter((id) => id !== "").slice(0, PAGE_SIZE_MAX);
}

// The tiles for photos that just arrived in the browser, so they are built by Tile like every other tile.
async function arrivedTiles(env: Env, event: OpenEvent, isHost: boolean, viewer: Viewer, ids: string[]): Promise<Response> {
  const photos = await loadArrivedPhotos(env, event, viewer, ids);
  return renderPage(
    <div id="grid">
      {photos.map((photo, index) => (
        <Tile event={event} photo={photo} isHost={isHost} hasLikes={event.likes_enabled === 1} index={index} />
      ))}
    </div>,
  );
}

type PageRequest = { event: OpenEvent; parts: EventPageParts[]; isHost: boolean; isPreview: boolean; revealed: boolean; viewer: Viewer; view: GridView };

function eventPage(env: Env, request: PageRequest): Promise<Response> {
  const { event, parts } = request;
  const css = partsCss(parts);
  return streamPage((children) => <EventShell event={event} siteTheme={event.site_theme} css={css}>{children}</EventShell>, eventBody(env, request), directStorage(env)?.origin);
}

// A company event shows its company's logo, never the host's.
function bandLogos(event: OpenEvent, spots: EventPageSpots[]): Child[] {
  if (event.site_id === null) return spots.flatMap((spot) => spot.logo ?? []);
  const logo = event.site_theme?.theme.logo;
  return logo ? [<CompanyLogo shareToken={event.share_token} logo={logo} />] : [];
}

async function eventBody(env: Env, { event, parts, isHost, isPreview, revealed, viewer, view }: PageRequest): Promise<Child> {
  const isCounted = !isHost && !isPreview;
  const partViewer: EventPageViewer = { event, isHost, guestId: viewer.guestId, seesEveryone: viewer.seesEveryone, revealed, hasName: viewer.name !== "" };
  const loads = parts.flatMap((part) => part.load?.(env, partViewer) ?? []);
  const data = await loadPage(env, event, viewer, view, isCounted, loads.map((load) => load.statement));
  const spots = loads.map((load, index) => {
    const result = data.partResults[index];
    if (!result) throw new Error("D1 batch returned fewer results than statements");
    return load.render(result);
  });
  const welcome = data.welcome;
  const props: PageProps = {
    event,
    name: viewer.name,
    isHost,
    isPreview,
    sort: view.sort,
    by: view.by,
    mine: view.mine,
    photos: data.photos,
    total: data.meta.total,
    clips: data.meta.clips,
    ownCount: data.ownCount,
    hasHighlights: data.meta.highlights === 1,
    cursor: nextCursor(view.sort, data.photos, PAGE_SIZE),
    albums: data.albums,
    uploaders: data.uploaders.map((u) => ({ name: u.guest_name, count: u.n })),
    eventDate: formatEventDate(event.event_date),
    welcome: { note: welcome?.note ?? null, signature: welcome?.signature ?? null, cover: welcome?.cover ?? null },
    reactions: reactionsOf(event),
    viewOnly: welcome?.just_me === 1 && !isHost,
    shareable: welcome?.shareable === 1 && welcome.just_me !== 1,
    offersNewEvent: !isHost && !isPreview && event.site_id === null,
    hasHiddenPhotos: !revealed && data.othersCount > 0,
    hasPendingOthers: data.hasPendingOthers,
    download: data.download,
    logos: bandLogos(event, spots),
    tabsAfterMine: [...spots.flatMap((spot) => spot.tabAfterMine ?? []), ...parts.map((part) => part.tabAfterMine?.(event))],
    tabs: spots.flatMap((spot) => spot.tab ?? []),
    strips: [...parts.map((part) => part.noticeBeforeStrips?.(env, event, isHost)), ...spots.flatMap((spot) => spot.strip ?? [])],
    settingsInYourName: [...spots.flatMap((spot) => spot.settingInYourName ?? []), ...parts.map((part) => part.settingInYourName?.(event, isHost))],
    sections: [...parts.map((part) => part.section?.(event, isHost)), ...spots.flatMap((spot) => spot.section ?? [])],
    sheetsAfterYourName: parts.map((part) => part.sheetAfterYourName?.(event)),
    sendsDirect: directStorage(env) !== null,
    takesClips: hasPaidFeatures(event.plan),
    asksForLocation: asksForLocation(env, event, isHost),
  };
  return <EventBody p={props} />;
}

async function showEvent(request: Request, env: Env, event: OpenEvent, parts: EventPageParts[]): Promise<Response> {
  const token = event.share_token;
  const name = (await actingName(request, env, event)) ?? "";
  const params = new URL(request.url).searchParams;
  const linkGuestId = guestId(request, token);
  const knownGuestId = eventGuestId(request, event.id);
  const gid = linkGuestId ?? knownGuestId ?? crypto.randomUUID();
  const isEventHost = (await eventHost(request, env, event)) !== null;
  const isPreview = isEventHost && params.get("preview") === "1";
  const isHost = isEventHost && !isPreview;
  const revealed = isRevealed(parseReveal(event));
  const viewer: Viewer = { guestId: gid, name, seesEveryone: isHost || revealed };
  const sort = parseSort(params.get("sort"), reactionsOf(event));
  const view: GridView = { sort, by: params.get("by") ?? "", mine: params.get("mine") === "1", tab: parseTab(params) };
  const isFragment = params.get("fragment") === "1";
  const ids = params.get("ids");
  if (isFragment && ids !== null) return arrivedTiles(env, event, isHost, viewer, parseIds(ids));
  if (isFragment) return gridFragment(env, event, isHost, viewer, view, parseCursor(params.get("after")), parseLimit(params.get("limit")));
  // The whole page always opens on every album; its script asks for a tab's photos as a fragment.
  const page = await eventPage(env, { event, parts, isHost, isPreview, revealed, viewer, view: { ...view, tab: null } });
  if (!linkGuestId && !isPreview) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
  if (!knownGuestId && !isPreview) page.headers.append("set-cookie", eventGuestIdSetCookie(event.id, gid));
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

// A company event installs under its app's name and colours; the manifest has one colour, so it takes the dark ones.
function eventManifest(event: OpenEvent): Response {
  const path = `/e/${event.share_token}`;
  const page = { name: event.name, shortName: event.name, startUrl: path, scope: path };
  const theme = event.site_theme?.theme;
  if (theme) {
    const colours = { themeColour: themeBarColours(theme).dark, backgroundColour: theme.colours.dark.background };
    return manifestResponse({ ...page, ...colours, name: guestTitle(event, event.site_theme), companyIcon: guestIcon(event.site_theme) });
  }
  const wrapper = event.site_id === null ? parseWrapper(event.wrapper) : "cobalt";
  return manifestResponse({ ...page, themeColour: themeColor(wrapper) });
}

async function reportUploadFailure(env: Env, event: OpenEvent): Promise<Response> {
  await recordUploadFailure(env, event.id);
  return new Response(null, { status: 204 });
}
