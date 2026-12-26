import { DAY_MS, type EventRow } from "../../core/event";
import { componentHtml, type SafeHtml } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { BACK_ICON } from "../../icons";
import { KIND_PATHS } from "./landing-sample";
import { renderPage } from "../../core/layout";
import { EventDocument, GridFragment, PAGE_SCRIPTS, Tile, type GridView, type PageProps, type PartsCss, type PhotoRow } from "../event-page";
import { COMMENT_MAX } from "../photo-actions";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "../../pages/signin-sheet";
import { UNKNOWN_PHOTO_BYTES } from "../../core/zip";
import { sampleGrid } from "./sample-grid";
import { SAMPLES, type SampleKind } from "./sample-kinds";

export const DEMO_GUEST = "You";
export const REACTIONS = { likes: true, comments: true };
const DEMO_TOKEN = "demo";
const DEMO_DAYS_LEFT = 88;
const SAMPLE_NOTE = "This is a sample event with made-up guests. Tap a photo, like it, read the comments. Nothing you do here is saved.";
const SAMPLE_LINE = "This is a sample event, so nothing you do here is saved.";

export function sampleToken(kind: SampleKind): string {
  return kind === "wedding" ? DEMO_TOKEN : `${DEMO_TOKEN}/${kind}`;
}

export function demoPath(kind: SampleKind): string {
  return kind === "wedding" ? "/demo" : `/demo?kind=${kind}`;
}

export function sampleEvent(kind: SampleKind = "wedding", now = Date.now()): EventRow {
  const { name, daysAgo } = SAMPLES[kind];
  return {
    id: 0,
    host_email: "",
    name,
    event_date: new Date(now - daysAgo * DAY_MS).toISOString().slice(0, 10),
    end_date: null,
    share_token: sampleToken(kind),
    expires_at: now + DEMO_DAYS_LEFT * DAY_MS,
    site_id: null,
    site_origin: null,
  };
}

// A tile like the server's own, for the page to copy when the visitor adds a photo.
const BLANK_PHOTO: PhotoRow = { pending: 0, id: "", guest_name: DEMO_GUEST, created_at: 0, album_id: null, likes: 0, comments: 0, liked: 0, mine: 1, starred: 0 };

async function sampleConfig(event: EventRow): Promise<SafeHtml> {
  const tile = await componentHtml(<Tile event={event} photo={BLANK_PHOTO} isHost={false} hasLikes={REACTIONS.likes} index={0} />);
  const config = { token: event.share_token, guest: DEMO_GUEST, eventName: event.name, commentMax: COMMENT_MAX, tile: String(tile), scripts: PAGE_SCRIPTS };
  return componentHtml(<div id="sample-config" hidden data-config={JSON.stringify(config)}></div>);
}

function homeLink(kind: SampleKind): string {
  const href = kind === "wedding" ? "/" : KIND_PATHS[kind];
  return `<a class="demo-home" href="${href}" aria-label="Back to everyone.camera">${BACK_ICON}</a>`;
}

function demoEndBar(makeHref: string): string {
  return `<div id="demo-end"><p>That’s the sample. Your event looks like this.</p><a class="button" href="${makeHref}">Create an event</a></div>`;
}

const DEMO_CSS = `<style>#viewer:has(#delete:not([hidden])) #copy-link { display: none; } #demo-end { grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; gap: var(--space-md); width: 100%; padding: var(--space-lg) var(--space-md); text-align: center; } #demo-end p { margin: 0; color: var(--muted); } #demo-end a.button { display: flex; align-items: center; justify-content: center; width: 100%; max-width: 24rem; min-height: 52px; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); text-decoration: none; font: 600 17px/1 var(--font); } #demo-end a.button:is(:hover, :active) { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); } #demo-end a.button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; } #top .demo-home { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -10px 0 -10px -12px; border-radius: 50%; color: var(--fg); } #top .demo-home svg { width: 24px; height: 24px; } #top .demo-home:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }</style>`;

export function demoFragment(kind: SampleKind, view: GridView): Promise<Response> {
  const { photos, meta } = sampleGrid(SAMPLES[kind].photos, view);
  return renderPage(<GridFragment event={sampleEvent(kind)} view={view} photos={photos} meta={meta} cursor="" isHost={false} hasLikes={REACTIONS.likes} />);
}

export type DemoPage = { kind: SampleKind; view: GridView; isSignedIn: boolean; css: PartsCss };

export async function demoDocument({ kind, view, isSignedIn, css }: DemoPage): Promise<Response> {
  const { photos, albums, note } = SAMPLES[kind];
  const event = sampleEvent(kind);
  const grid = sampleGrid(photos, view);
  const props: PageProps = {
    event,
    name: DEMO_GUEST,
    isHost: false,
    isPreview: false,
    sort: view.sort,
    by: view.by,
    mine: view.mine,
    photos: grid.photos,
    albums,
    uploaders: [...new Set(photos.map((p) => p.guest))].sort().map((name) => ({ name, count: photos.filter((p) => p.guest === name).length })),
    eventDate: "Sample event",
    welcome: { note: kind === "wedding" ? SAMPLE_NOTE : `${note} ${SAMPLE_LINE}`, signature: null, cover: null },
    reactions: REACTIONS,
    viewOnly: false,
    waitsForStart: null,
    asksForLocation: false,
    shareable: false,
    offersNewEvent: false,
    offersDigest: false,
    offersHomeScreen: false,
    hasHiddenPhotos: false,
    hasPendingOthers: false,
    download: { n: photos.length, bytes: photos.length * UNKNOWN_PHOTO_BYTES, clips: 0 },
    logo: null,
    tabsAfterMine: [],
    tabs: [],
    strips: [],
    settingsInYourName: [],
    sections: [],
    sheetsAfterYourName: [],
    sendsDirect: false,
    takesClips: false,
    total: grid.meta.total,
    clips: 0,
    ownCount: 0,
    hasHighlights: grid.meta.highlights === 1,
    cursor: "",
  };
  const page = await (await renderPage(<EventDocument p={props} css={css} scripts={[clientScriptUrl("sample")]} />)).text();
  const config = await sampleConfig(event);
  const makeHref = isSignedIn ? "/host/new" : CREATE_SIGN_IN;
  const withDemo = page
    .replace('<header id="top"><h1>', `<header id="top">${homeLink(kind)}<h1>`)
    .replace('<div id="grid-end"', `${demoEndBar(makeHref)}<div id="grid-end"`)
    .replace("</head>", `${DEMO_CSS}<meta name="robots" content="noindex"></head>`)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, `${config}${isSignedIn ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}</body>`);
  return new Response(withDemo, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

