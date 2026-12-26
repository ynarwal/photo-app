import { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv, EventPageParts, EventPageViewer } from "../../core/feature";
import { eventGate } from "../../core/access";
import { earlyRead, type EarlyStart, type SeenEvent } from "../../core/early-reads";
import { findEvent, type OpenEvent } from "../../core/queries";
import { guestHead, guestIcon, guestTitle, renderPage, streamPage, type StyleDelivery } from "../../core/layout";
import { stylesheet } from "../../pages/stylesheet";
import { getCookie, GUEST_NAME_MAX, eventGuestId, eventGuestIdSetCookie, guestId, guestName, guestNameSetCookie, hasPaidFeatures, keepGuestName, reactionsOf } from "../../core/event";
import { startStage, startWords } from "../../core/event-start";
import { guestIdSetCookie, signedGuestId } from "../../core/guest-id";
import { SESSION_COOKIE, eventHost, actingName } from "../../core/host-session";
import { componentHtml, formatEventDates, keepOutOfCache, manifestResponse, notFound } from "../../core/html";
import { joinScreen } from "../../core/join-screen";
import { isRevealed, parseReveal } from "../../core/reveal";
import { themeBarColours } from "../../core/theme-css";
import { directStorage } from "../photo-files";
import { asksForLocation } from "../photo-map";
import { NameForm } from "./sheets";
import { EventBody, EventShell } from "./views";
import { GridFragment } from "./grid-fragment";
import { CompanyLogo } from "./header";
import { Tile } from "./tile";
import { PAGE_SIZE, PAGE_SIZE_MAX, nextCursor, parseCursor, parseLimit, parseSort, parseTab, partsCss, type GridView, type PageProps, type Viewer } from "./page";
import { gridPage, loadArrivedPhotos, loadJoinDetails, loadPage, recordOpen, recordUploadFailure } from "./queries";

export const routes = new Hono<AppEnv>();

routes.get("/", eventGate(), (c) => withServerTiming(() => showEvent(c.req.raw, c.env, c.var.event, c.var.eventPageParts, (recorded) => c.executionCtx.waitUntil(recorded))));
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
    if (isNameSubmit) return submitName(request, env, event);
    const recorded: Promise<void>[] = [];
    const page = await showEvent(request, env, event, parts, (record) => recorded.push(record));
    await Promise.all(recorded);
    return page;
  });
}

async function namePrompt(request: Request, env: Env, event: OpenEvent, value = "", error = "", status = 200): Promise<Response> {
  const details = await loadJoinDetails(env, event, guestId(request, event.share_token) ?? "");
  const form = await componentHtml(<NameForm event={event} value={value} error={error} button="Join" autofocus showPrivacy />);
  return joinScreen({ title: guestTitle(event, event.site_theme), head: guestHead(event, event.site_theme), icon: guestIcon(event.site_theme) }, "Your name shows next to the photos you add.", form, details, status);
}

async function gridFragment(env: Env, event: OpenEvent, isHost: boolean, viewer: Viewer, view: GridView, params: URLSearchParams): Promise<Response> {
  const limit = parseLimit(params.get("limit"));
  const { photos, meta } = await gridPage.load(env, event, viewer, view, parseCursor(params.get("after")), limit);
  return renderPage(<GridFragment event={event} view={view} photos={photos} meta={meta} cursor={nextCursor(view.sort, photos, limit)} isHost={isHost} hasLikes={event.likes_enabled === 1} />);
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

// Which stylesheet this browser was last sent inside the page. The service worker saves the file on that visit, so later pages link it.
const STYLES_COOKIE = "styles";
const STYLES_COOKIE_TTL_S = 30 * 24 * 60 * 60;

type PageRequest = { event: OpenEvent; parts: EventPageParts[]; isHost: boolean; isPreview: boolean; revealed: boolean; viewer: Viewer; view: GridView };

function eventPage(env: Env, request: PageRequest, styles: StyleDelivery): Promise<Response> {
  const { event, parts } = request;
  const css = partsCss(parts);
  return streamPage((children) => <EventShell event={event} siteTheme={event.site_theme} css={css} styles={styles}>{children}</EventShell>, eventBody(env, request), directStorage(env)?.origin);
}

function companyLogo(event: OpenEvent): Child {
  const logo = event.site_theme?.theme.logo;
  return logo ? <CompanyLogo shareToken={event.share_token} logo={logo} /> : null;
}

function partLoads(env: Env, event: SeenEvent, viewer: Viewer, isHost: boolean, parts: EventPageParts[]) {
  const partViewer: EventPageViewer = { event, isHost, guestId: viewer.guestId, seesEveryone: viewer.seesEveryone, revealed: isRevealed(parseReveal(event)), hasName: viewer.name !== "" };
  return parts.flatMap((part) => part.load?.(env, partViewer) ?? []);
}

// The parts are the same on every request, so they aren't in the key.
const pageData = earlyRead(
  (env: Env, event: SeenEvent, viewer: Viewer, view: GridView, isHost: boolean, parts: EventPageParts[]) =>
    loadPage(env, event, viewer, view, partLoads(env, event, viewer, isHost, parts).map((load) => load.statement)),
  (event, viewer, view, isHost) => JSON.stringify([event, viewer, view, isHost]),
);

async function eventBody(env: Env, { event, parts, isHost, isPreview, revealed, viewer, view }: PageRequest): Promise<Child> {
  const loads = partLoads(env, event, viewer, isHost, parts);
  const data = await pageData.load(env, event, viewer, view, isHost, parts);
  const spots = loads.map((load, index) => {
    const result = data.partResults[index];
    if (!result) throw new Error("D1 batch returned fewer results than statements");
    return load.render(result);
  });
  const welcome = data.welcome;
  const stage = startStage(event);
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
    eventDate: formatEventDates(event),
    welcome: { note: welcome?.note ?? null, signature: welcome?.signature ?? null, cover: welcome?.cover ?? null },
    reactions: reactionsOf(event),
    viewOnly: welcome?.just_me === 1 && !isHost,
    beforeStart: isHost || welcome?.just_me === 1 || stage === "started" ? null : { stage, words: startWords(event) },
    shareable: welcome?.shareable === 1 && welcome.just_me !== 1,
    offersNewEvent: !isHost && !isPreview && event.site_id === null,
    offersDigest: true,
    offersHomeScreen: true,
    hasHiddenPhotos: !revealed && data.hasOthersPhotos,
    hasPendingOthers: data.hasPendingOthers,
    download: data.download,
    logo: companyLogo(event),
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

async function showEvent(request: Request, env: Env, event: OpenEvent, parts: EventPageParts[], afterReply: (work: Promise<void>) => void): Promise<Response> {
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
  const view = parseView(params, event);
  const isFragment = params.get("fragment") === "1";
  const ids = params.get("ids");
  if (isFragment && ids !== null) return arrivedTiles(env, event, isHost, viewer, parseIds(ids));
  if (isFragment) return gridFragment(env, event, isHost, viewer, view, params);
  // The whole page always opens on every album; its script asks for a tab's photos as a fragment.
  const isOpenedInBrowser = request.headers.get("sec-fetch-dest") === "document";
  const isFirstVisit = isOpenedInBrowser && getCookie(request, STYLES_COOKIE) !== stylesheet().hash;
  if (!isEventHost) afterReply(recordOpen(env, event.id, gid).catch((err: unknown) => console.error("could not record that a guest opened the page", err)));
  // A guest whose id isn't signed, such as one given out before ids were, gets it signed here and stays the same guest.
  const newGuestIdCookie = isPreview ? Promise.resolve(null) : reissuedGuestIdCookie(request, env, event, gid);
  const page = await eventPage(env, { event, parts, isHost, isPreview, revealed, viewer, view: { ...view, tab: null } }, isFirstVisit ? "inline" : "linked");
  if (isFirstVisit) page.headers.append("set-cookie", `${STYLES_COOKIE}=${stylesheet().hash}; Path=/e; Max-Age=${STYLES_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`);
  const guestIdCookie = await newGuestIdCookie;
  if (guestIdCookie) page.headers.append("set-cookie", guestIdCookie);
  if (!knownGuestId && !isPreview) page.headers.append("set-cookie", eventGuestIdSetCookie(event.id, gid));
  if (isEventHost) keepOutOfCache(page);
  return isPreview ? page : keepGuestName(request, page);
}

async function reissuedGuestIdCookie(request: Request, env: Env, event: OpenEvent, gid: string): Promise<string | null> {
  if ((await signedGuestId(request, env, event)) === gid) return null;
  return guestIdSetCookie(env, event, gid);
}

function parseView(params: URLSearchParams, event: SeenEvent): GridView {
  return { sort: parseSort(params.get("sort"), reactionsOf(event)), by: params.get("by") ?? "", mine: params.get("mine") === "1", tab: parseTab(params) };
}

// For a guest who has been here before, as the reads need their id. Hosts see more, so theirs wait for the access check.
export function startPageReads(parts: EventPageParts[]): EarlyStart {
  return {
    path: "",
    start: (request, env, event) => {
      const params = new URL(request.url).searchParams;
      const gid = guestId(request, event.share_token);
      const isHost = getCookie(request, SESSION_COOKIE) !== null;
      if (!gid || isHost || params.get("ids") !== null) return;
      const viewer: Viewer = { guestId: gid, name: guestName(request) ?? "", seesEveryone: isRevealed(parseReveal(event)) };
      const view = parseView(params, event);
      if (params.get("fragment") === "1") gridPage.start(env, event, viewer, view, parseCursor(params.get("after")), parseLimit(params.get("limit")));
      else pageData.start(env, event, viewer, { ...view, tab: null }, false, parts);
    },
  };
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
      "set-cookie": guestNameSetCookie(name),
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
  return manifestResponse(page);
}

async function reportUploadFailure(env: Env, event: OpenEvent): Promise<Response> {
  await recordUploadFailure(env, event.id);
  return new Response(null, { status: 204 });
}
