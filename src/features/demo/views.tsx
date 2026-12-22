import { DAY_MS, type EventRow } from "../../core/event";
import { trusted } from "../../core/html";
import { BACK_ICON } from "../../icons";
import { KIND_PATHS } from "./landing-sample";
import { renderPage } from "../../core/layout";
import { EventDocument, type PageProps, type PartsCss, type PhotoRow } from "../event-page";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "../../pages/signin-sheet";
import { UNKNOWN_PHOTO_BYTES } from "../../core/zip";
import { SAMPLES, type SampleKind, type SamplePhotos } from "./sample-kinds";

export const DEMO_GUEST = "You";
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
  const { name, daysAgo, wrapper } = SAMPLES[kind];
  return {
    id: 0,
    host_email: "",
    name,
    event_date: new Date(now - daysAgo * DAY_MS).toISOString().slice(0, 10),
    share_token: sampleToken(kind),
    wrapper,
    expires_at: now + DEMO_DAYS_LEFT * DAY_MS,
    site_id: null,
    site_origin: null,
  };
}

function photoRows(photos: SamplePhotos, sort: PageProps["sort"], by: string, mine: boolean): PhotoRow[] {
  if (mine) return [];
  const rows = photos.filter((p) => by === "" || p.guest === by).map((p) => ({
    pending: 0,
    id: p.id,
    guest_name: p.guest,
    created_at: Date.now() - 3 * 3600_000,
    album_id: p.album,
    likes: p.likes,
    comments: p.comments.length,
    liked: 0,
    mine: 0,
    starred: p.starred ? 1 : 0,
  }));
  if (sort === "oldest") return rows.reverse();
  if (sort === "liked") return rows.sort((x, y) => y.likes - x.likes);
  return rows;
}

const DEMO_PICKER = `<input type="file" id="demo-pick" accept="image/*" multiple hidden>`;

// Nothing is sent anywhere: picked files only live in this page until it reloads.
const DEMO_SCRIPT = `<script>${trusted(`
const RING_SVG = '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ring" cx="14" cy="14" r="12.5" pathLength="100" stroke-dasharray="0 100"/><g transform="translate(4 4.5) scale(.8)"><path d="M6.5 19a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.7 9.5 4.8 4.8 0 0 1 17.5 19z"/></g></svg>';
const FINISH_MS = 1000;
const TICK_MS = 50;
const COUNT_STEP_MS = 180;
const pick = document.getElementById("demo-pick");
const grid = document.getElementById("grid");
const counter = document.getElementById("counter");
let shown = Number(counter.textContent);
let finished = shown;

function rollCounterTo(n) {
  const timer = setInterval(() => {
    shown += 1;
    counter.textContent = String(shown).padStart(3, "0");
    counter.setAttribute("aria-label", shown + (shown === 1 ? " photo" : " photos"));
    if (shown >= n) clearInterval(timer);
  }, COUNT_STEP_MS);
}

function pretendUpload(file) {
  const url = URL.createObjectURL(file);
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.demo = "1";
  tile.innerHTML = '<span class="local"><img alt=""></span><span class="cloud" role="img" aria-label="Uploading">' + RING_SVG + '</span>';
  tile.querySelector("img").src = url;
  grid.prepend(tile);
  const ring = tile.querySelector(".ring");
  let elapsed = 0;
  const timer = setInterval(() => {
    elapsed += TICK_MS;
    const pct = Math.min(100, Math.round((elapsed / FINISH_MS) * 100));
    ring.setAttribute("stroke-dasharray", pct + " " + (100 - pct));
    if (elapsed < FINISH_MS) return;
    clearInterval(timer);
    const done = document.createElement("figure");
    done.dataset.demo = "done";
    const img = document.createElement("img");
    img.alt = "Your photo";
    img.src = url;
    done.append(img);
    tile.replaceWith(done);
    finished += 1;
    rollCounterTo(finished);
  }, TICK_MS);
}

pick.addEventListener("change", () => {
  for (const file of pick.files) pretendUpload(file);
  pick.value = "";
});

addEventListener("click", (e) => {
  const button = e.target.closest("#add, #camera");
  if (!button) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const isCamera = button.id === "camera";
  if (isCamera) pick.setAttribute("capture", "environment");
  else pick.removeAttribute("capture");
  pick.multiple = !isCamera;
  pick.click();
}, true);
`)}</script>`;

function homeLink(kind: SampleKind): string {
  const href = kind === "wedding" ? "/" : KIND_PATHS[kind];
  return `<a class="demo-home" href="${href}" aria-label="Back to everyone.camera">${BACK_ICON}</a>`;
}

function demoEndBar(makeHref: string): string {
  return `<div id="demo-end"><p>That’s the sample. Your event looks like this.</p><a class="button" href="${makeHref}">Create an event</a></div>`;
}

const DEMO_CSS = `<style>#grid .uploading[data-demo] img { opacity: 0.5; } #grid .uploading[data-demo] .local { display: block; background: var(--line); } #demo-end { grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; gap: var(--space-md); width: 100%; padding: var(--space-lg) var(--space-md); text-align: center; } #demo-end p { margin: 0; color: var(--muted); } #demo-end a.button { display: flex; align-items: center; justify-content: center; width: 100%; max-width: 24rem; min-height: 52px; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); text-decoration: none; font: 600 17px/1 var(--font); } #demo-end a.button:is(:hover, :active) { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); } #demo-end a.button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; } #top .demo-home { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -10px 0 -10px -12px; border-radius: 50%; color: var(--fg); } #top .demo-home svg { width: 24px; height: 24px; } #top .demo-home:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }</style>`;

export type DemoView = { kind: SampleKind; sort: PageProps["sort"]; by: string; mine: boolean; isSignedIn: boolean; css: PartsCss };

export async function demoDocument({ kind, sort, by, mine, isSignedIn, css }: DemoView): Promise<Response> {
  const { photos, albums, note } = SAMPLES[kind];
  const event = sampleEvent(kind);
  const photoRowsList = photoRows(photos, sort, by, mine);
  const props: PageProps = {
    event,
    name: DEMO_GUEST,
    isHost: false,
    isPreview: false,
    sort,
    by,
    mine,
    photos: photoRowsList,
    albums,
    uploaders: [...new Set(photos.map((p) => p.guest))].sort().map((name) => ({ name, count: photos.filter((p) => p.guest === name).length })),
    eventDate: "Sample event",
    welcome: { note: kind === "wedding" ? SAMPLE_NOTE : `${note} ${SAMPLE_LINE}`, signature: null, cover: null },
    reactions: { likes: true, comments: true },
    viewOnly: false,
    asksForLocation: false,
    shareable: false,
    offersNewEvent: false,
    hasHiddenPhotos: false,
    hasPendingOthers: false,
    download: { n: photoRowsList.length, bytes: photoRowsList.length * UNKNOWN_PHOTO_BYTES, clips: 0 },
    logos: [],
    tabsAfterMine: [],
    tabs: [],
    strips: [],
    settingsInYourName: [],
    sections: [],
    sheetsAfterYourName: [],
    sendsDirect: false,
    takesClips: false,
    total: photoRowsList.length,
    clips: 0,
    ownCount: 0,
    hasHighlights: photoRowsList.some((p) => p.starred === 1),
    cursor: "",
  };
  const page = await (await renderPage(<EventDocument p={props} css={css} />)).text();
  const makeHref = isSignedIn ? "/host/new" : CREATE_SIGN_IN;
  const withDemo = page
    .replace('<header id="top"><h1>', `<header id="top">${homeLink(kind)}<h1>`)
    .replace('<div id="grid-end"', `${demoEndBar(makeHref)}<div id="grid-end"`)
    .replace("</head>", `${DEMO_CSS}<meta name="robots" content="noindex"></head>`)
    .replace('<body class="event">', `<body class="event">${DEMO_PICKER}`)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, `${DEMO_SCRIPT}${isSignedIn ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}</body>`);
  return new Response(withDemo, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

