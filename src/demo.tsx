import { sessionEmail } from "./auth";
import { EventDocument, type PageProps } from "./event-body";
import type { PhotoRow } from "./event-grid";
import { COMMENT_MAX } from "./event-viewer";
import { SORTS } from "./event-sheets";
import { DAY_MS, type EventRow } from "./expiry";
import { SHARE_ORIGIN, notFound, trusted } from "./html";
import { renderPage } from "./layout";
import { slideshowDocument } from "./slideshow";
import { SIGNIN_SCRIPT, SIGNIN_SHEET } from "./pages/signin-sheet";
import { UNKNOWN_PHOTO_BYTES, zipStream } from "./zip";

export const DEMO_PATH_PATTERN = /^\/e\/demo(\/.*)?$/;

const DEMO_TOKEN = "demo";
const DEMO_GUEST = "You";
const SAMPLE_LIKERS = ["Nana Rose", "Leo", "Sam", "Jordan", "Ana", "Priya", "Maya", "Theo", "Uncle Dev", "Kira", "Tomás", "Bea", "Felix"];
const DEMO_DAYS_AGO = 2;
const DEMO_DAYS_LEFT = 88;
const SAMPLE_NOTE = "This is a sample event with made-up guests. Tap a photo, like it, read the comments. Nothing you do here is saved.";
const SAMPLE_ALBUMS = [
  { id: 1, name: "Ceremony" },
  { id: 2, name: "Party" },
];

type SceneKind = "dusk" | "lights" | "sea" | "peaks" | "petals";
type SamplePhoto = {
  id: string;
  guest: string;
  album: number | null;
  likes: number;
  starred: boolean;
  scene: SceneKind;
  colors: [string, string, string];
  portrait: boolean;
  people: number;
  comments: { guest_name: string; body: string }[];
};

function sampleId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export const SAMPLE_PHOTOS: [SamplePhoto, ...SamplePhoto[]] = [
  { id: sampleId(1), guest: "Priya", album: 1, likes: 12, starred: true, scene: "dusk", colors: ["#f6a35b", "#e0566b", "#3b1d4a"], portrait: false, people: 2, comments: [{ guest_name: "Nana Rose", body: "My favourite of the whole day" }, { guest_name: "Leo", body: "Frame this one!" }] },
  { id: sampleId(2), guest: "Sam", album: 2, likes: 8, starred: true, scene: "lights", colors: ["#1a1430", "#ffcf7a", "#ff8a5c"], portrait: false, people: 5, comments: [{ guest_name: "Jordan", body: "Best dance floor ever" }] },
  { id: sampleId(3), guest: "Jordan", album: null, likes: 3, starred: false, scene: "sea", colors: ["#8fd3f4", "#2a7fb8", "#f1d9a7"], portrait: false, people: 0, comments: [] },
  { id: sampleId(4), guest: "Nana Rose", album: 1, likes: 9, starred: false, scene: "petals", colors: ["#f7e4e8", "#e88aa0", "#ffffff"], portrait: true, people: 0, comments: [{ guest_name: "Priya", body: "So pretty" }] },
  { id: sampleId(5), guest: "Leo", album: null, likes: 2, starred: false, scene: "peaks", colors: ["#bcd7f2", "#4f6d8f", "#ffffff"], portrait: true, people: 0, comments: [] },
  { id: sampleId(6), guest: "Priya", album: 2, likes: 5, starred: false, scene: "lights", colors: ["#0f1a2e", "#9fd8ff", "#ffe9a8"], portrait: true, people: 3, comments: [] },
  { id: sampleId(7), guest: "Ana", album: null, likes: 1, starred: false, scene: "dusk", colors: ["#ffd9a0", "#f08a4b", "#2e4a3a"], portrait: false, people: 0, comments: [] },
  { id: sampleId(8), guest: "Sam", album: 1, likes: 4, starred: false, scene: "petals", colors: ["#e9f1e4", "#9cc59a", "#fdf3c4"], portrait: false, people: 0, comments: [] },
  { id: sampleId(9), guest: "Jordan", album: null, likes: 6, starred: true, scene: "sea", colors: ["#ffb38a", "#5a4a8a", "#d9b48f"], portrait: false, people: 2, comments: [{ guest_name: "Ana", body: "That sky!" }] },
  { id: sampleId(10), guest: "Leo", album: 2, likes: 2, starred: false, scene: "lights", colors: ["#20112a", "#ff9ecf", "#ffd27a"], portrait: false, people: 4, comments: [] },
  { id: sampleId(11), guest: "Nana Rose", album: 1, likes: 7, starred: false, scene: "dusk", colors: ["#fbc2a4", "#c45d7c", "#2a2340"], portrait: true, people: 2, comments: [] },
  { id: sampleId(12), guest: "Ana", album: null, likes: 0, starred: false, scene: "peaks", colors: ["#ffcfa8", "#7a5c7e", "#fff4e6"], portrait: false, people: 0, comments: [] },
  { id: sampleId(13), guest: "Priya", album: 2, likes: 3, starred: false, scene: "petals", colors: ["#fff1d6", "#f4b942", "#e85d4a"], portrait: true, people: 0, comments: [] },
  { id: sampleId(14), guest: "Sam", album: null, likes: 1, starred: false, scene: "sea", colors: ["#cbe9f7", "#3e9cc4", "#efe1c0"], portrait: true, people: 1, comments: [] },
  { id: sampleId(15), guest: "Jordan", album: 2, likes: 10, starred: false, scene: "lights", colors: ["#1c1020", "#ffb45c", "#fff0c2"], portrait: false, people: 6, comments: [{ guest_name: "Sam", body: "Who taught Theo to dance?" }, { guest_name: "Priya", body: "Nobody, clearly" }] },
];

export function sampleEvent(now = Date.now()): EventRow {
  return {
    id: 0,
    host_email: "",
    name: "Maya & Theo’s wedding",
    event_date: new Date(now - DEMO_DAYS_AGO * DAY_MS).toISOString().slice(0, 10),
    share_token: DEMO_TOKEN,
    wrapper: "cobalt",
    expires_at: now + DEMO_DAYS_LEFT * DAY_MS,
  };
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function person(x: number, base: number, scale: number, fill: string): string {
  const head = `<circle cx="${x}" cy="${base - 170 * scale}" r="${38 * scale}" fill="${fill}"/>`;
  const body = `<path d="M${x - 70 * scale} ${base}Q${x - 70 * scale} ${base - 120 * scale} ${x} ${base - 120 * scale}Q${x + 70 * scale} ${base - 120 * scale} ${x + 70 * scale} ${base}Z" fill="${fill}"/>`;
  return head + body;
}

function crowd(count: number, width: number, height: number, fill: string, random: () => number): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count) * width + (random() - 0.5) * 60;
    out += person(x, height + 10, 1.1 + random() * 0.6, fill);
  }
  return out;
}

function scene(photo: SamplePhoto, width: number, height: number): string {
  const [a, b, c] = photo.colors;
  const random = seeded(Number(photo.id.slice(-4)) * 7919);
  const backdrop = (top: string, bottom: string, blur: number) =>
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><filter id="f"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><rect width="${width}" height="${height}" fill="url(#g)"/>`;
  const sky = backdrop(a, b, width / 90);
  if (photo.scene === "dusk") {
    const hills = [0.62, 0.72, 0.84]
      .map((level, i) => `<path d="M0 ${height * level}Q${width * (0.3 + i * 0.1)} ${height * (level - 0.12)} ${width} ${height * (level + 0.02)}V${height}H0Z" fill="${c}" opacity="${0.55 + i * 0.2}"/>`)
      .join("");
    const sun = `<circle cx="${width * 0.68}" cy="${height * 0.5}" r="${width * 0.09}" fill="#fff3d1" opacity="0.9"/>`;
    const couple = photo.people ? person(width * 0.42, height + 10, height / 420, c) + person(width * 0.55, height + 10, height / 460, c) : "";
    return sky + sun + hills + couple;
  }
  if (photo.scene === "lights") {
    let bulbs = "";
    for (let i = 0; i < 46; i++) {
      const colour = i % 3 === 0 ? c : b;
      bulbs += `<circle cx="${random() * width}" cy="${random() * height * 0.7}" r="${10 + random() * width * 0.04}" fill="${colour}" opacity="${0.35 + random() * 0.5}"/>`;
    }
    return `${backdrop("#000000", a, width / 90)}<g filter="url(#f)">${bulbs}</g>${crowd(photo.people, width, height, "#07060a", random)}`;
  }
  if (photo.scene === "sea") {
    const horizon = height * 0.55;
    const sea = `<rect y="${horizon}" width="${width}" height="${height - horizon}" fill="${b}"/><rect y="${horizon}" width="${width}" height="6" fill="#ffffff" opacity="0.35"/>`;
    const glow = `<ellipse cx="${width * 0.5}" cy="${horizon + 60}" rx="${width * 0.05}" ry="${height * 0.12}" fill="#fff6dc" opacity="0.4" filter="url(#f)"/><circle cx="${width * 0.5}" cy="${horizon - height * 0.12}" r="${width * 0.07}" fill="#fff6dc" opacity="0.85"/>`;
    const sand = `<path d="M0 ${height * 0.82}Q${width * 0.5} ${height * 0.76} ${width} ${height * 0.86}V${height}H0Z" fill="${c}"/>`;
    const people = photo.people ? crowd(photo.people, width * 0.5, height, "#1d1a24", random).replace(/<(circle|path) /g, `<$1 transform="translate(${width * 0.25} 0)" `) : "";
    return `${backdrop(a, "#ffffff", width / 60)}${glow}${sea}${sand}${people}`;
  }
  if (photo.scene === "peaks") {
    const peak = (x: number, top: number, span: number, fill: string) =>
      `<path d="M${x - span} ${height}L${x} ${top}L${x + span} ${height}Z" fill="${fill}"/><path d="M${x - span * 0.22} ${top + (height - top) * 0.22}L${x} ${top}L${x + span * 0.22} ${top + (height - top) * 0.22}L${x + span * 0.08} ${top + (height - top) * 0.18}L${x - span * 0.06} ${top + (height - top) * 0.25}Z" fill="${c}"/>`;
    return sky + peak(width * 0.3, height * 0.32, width * 0.5, b) + peak(width * 0.75, height * 0.42, width * 0.45, b) + `<rect y="${height * 0.86}" width="${width}" height="${height * 0.14}" fill="#2f3b33"/>`;
  }
  const petals: string[] = [];
  for (let i = 0; i < 38; i++) {
    const x = random() * width;
    const y = random() * height;
    const size = 18 + random() * width * 0.035;
    petals.push(`<ellipse cx="${x}" cy="${y}" rx="${size}" ry="${size * 0.55}" transform="rotate(${Math.round(random() * 180)} ${x} ${y})" fill="${i % 4 === 0 ? c : b}" opacity="${0.55 + random() * 0.4}"/>`);
  }
  const blurred = petals.slice(0, petals.length / 2).join("");
  return `${backdrop(a, a, width / 90)}<g filter="url(#f)" opacity="0.6">${blurred}</g>${petals.join("")}`;
}

export function samplePhotoSvg(photo: SamplePhoto): string {
  const width = photo.portrait ? 900 : 1200;
  const height = photo.portrait ? 1200 : 900;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${scene(photo, width, height)}</svg>`;
}

function photoRows(sort: string, by: string, mine: boolean): PhotoRow[] {
  if (mine) return [];
  const rows = SAMPLE_PHOTOS.filter((p) => by === "" || p.guest === by).map((p) => ({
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
  if (!e.target.closest("#add")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  pick.click();
}, true);
`)}</script>`;

function demoEndBar(makeHref: string): string {
  return `<div id="demo-end"><p>That’s the sample. Your event looks like this.</p><a class="button" href="${makeHref}">Create an event</a></div>`;
}

const DEMO_CSS = `<style>#grid .uploading[data-demo] img { opacity: 0.5; } #grid .uploading[data-demo] .local { display: block; background: var(--line); } #demo-end { display: flex; flex-direction: column; align-items: center; gap: var(--space-md); width: 100%; padding: var(--space-lg) var(--space-md); text-align: center; font-weight: 700; } #demo-end p { margin: 0; } #demo-end a.button { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); text-decoration: none; font-weight: 700; } #demo-end a.button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; } #demo-end a.button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }</style>`;

export async function demoPage(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  if (params.get("fragment") === "1") return notFound();
  const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
  const by = SAMPLE_PHOTOS.some((p) => p.guest === params.get("by")) ? params.get("by")! : "";
  const mine = params.get("mine") === "1";
  const event = sampleEvent();
  const photoRowsList = photoRows(sort, by, mine);
  const props: PageProps = {
    event,
    name: DEMO_GUEST,
    isHost: false,
    isPreview: false,
    sort,
    by,
    mine,
    photos: photoRowsList,
    albums: SAMPLE_ALBUMS,
    uploaders: [...new Set(SAMPLE_PHOTOS.map((p) => p.guest))].sort().map((name) => ({ name, count: SAMPLE_PHOTOS.filter((p) => p.guest === name).length })),
    eventDate: "Sample event",
    welcome: { note: SAMPLE_NOTE, signature: null, cover: null },
    faces: { enabled: false, opted: false },
    viewOnly: false,
    guestbook: false,
    guestbookCount: 0,
    shareable: false,
    challenges: [],
    reveal: null,
    hasPendingOthers: false,
    download: { n: photoRowsList.length, bytes: photoRowsList.length * UNKNOWN_PHOTO_BYTES },
    total: photoRowsList.length,
    ownCount: 0,
    hasHighlights: photoRowsList.some((p) => p.starred === 1),
    cursor: "",
  };
  const isSignedIn = (await sessionEmail(request, env)) !== null;
  const page = await (await renderPage(<EventDocument p={props} />)).text();
  const makeHref = isSignedIn ? "/host/new" : "/login";
  const withDemo = page
    .replace('<div id="grid-end"', `${demoEndBar(makeHref)}<div id="grid-end"`)
    .replace("</head>", `${DEMO_CSS}<meta name="robots" content="noindex"></head>`)
    .replace('<body class="event">', `<body class="event">${DEMO_PICKER}`)
    .replace(/<\/body>(?![\s\S]*<\/body>)/, `${DEMO_SCRIPT}${isSignedIn ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}</body>`);
  return new Response(withDemo, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

const SVG_HEADERS = {
  "content-type": "image/svg+xml",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=86400",
};

async function photoFile(request: Request, env: Env, photo: SamplePhoto, kind: string, download: boolean): Promise<Response> {
  const real = await env.PHOTOS.get(`demo/${photo.id}/${kind}`, { onlyIf: request.headers });
  if (real) {
    const headers: Record<string, string> = {
      "content-type": "image/jpeg",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=86400",
      etag: real.httpEtag,
    };
    if (download) headers["content-disposition"] = `attachment; filename="sample-${photo.id.slice(-2)}.jpg"`;
    if (!("body" in real)) return new Response(null, { status: 304, headers });
    return new Response((real as R2ObjectBody).body, { headers });
  }
  const disposition: Record<string, string> = download ? { "content-disposition": `attachment; filename="sample-${photo.id.slice(-2)}.svg"` } : {};
  return new Response(samplePhotoSvg(photo), { headers: { ...SVG_HEADERS, ...disposition } });
}

function zipResponse(ids: string | null): Response {
  const wanted = ids === null ? null : new Set(ids.split(","));
  const photos = SAMPLE_PHOTOS.filter((p) => wanted === null || wanted.has(p.id));
  const encoder = new TextEncoder();
  const entries = photos.map((p) => ({
    name: `${p.guest.toLowerCase().replace(/[^a-z]+/g, "-")}-${p.id.slice(-2)}.svg`,
    time: Date.now(),
    open: async () => new Blob([encoder.encode(samplePhotoSvg(p))]).stream(),
  }));
  return new Response(zipStream(entries), {
    headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="sample-event.zip"', "x-content-type-options": "nosniff" },
  });
}

async function postedComment(request: Request): Promise<string | null> {
  const data: unknown = await request.json().catch(() => null);
  const isObject = typeof data === "object" && data !== null && "body" in data;
  if (!isObject || typeof data.body !== "string") return null;
  const body = data.body.trim();
  const fits = body.length > 0 && body.length <= COMMENT_MAX;
  return fits ? body : null;
}

const PHOTO_ACTION_PATTERN = /^\/photos\/([0-9a-f-]{36})\/(thumb|display|original|like|comments)$/;

function sampleSlideshow(): Promise<Response> {
  return slideshowDocument({
    name: sampleEvent().name,
    base: "/e/demo",
    joinUrl: `${SHARE_ORIGIN}/demo`,
    hint: "Scan to add your photos",
    wrapper: "cobalt",
    samplePhotoIds: SAMPLE_PHOTOS.map((p) => p.id),
  });
}

export async function demoRoute(request: Request, env: Env, match: RegExpExecArray): Promise<Response> {
  const rest = match[1] ?? "";
  const method = request.method;
  const url = new URL(request.url);
  if (rest === "/name" && method === "POST") return new Response(null, { status: 303, headers: { location: "/demo" } });
  if (rest === "/slideshow" && method === "GET") return sampleSlideshow();
  if (rest === "/photos.zip" && method === "GET") return zipResponse(url.searchParams.get("ids"));
  const action = PHOTO_ACTION_PATTERN.exec(rest);
  const photo = SAMPLE_PHOTOS.find((p) => p.id === action?.[1]);
  if (!action || !photo) return notFound();
  const kind = action[2]!;
  const isFile = kind === "thumb" || kind === "display" || kind === "original";
  if (isFile && method === "GET") return photoFile(request, env, photo, kind, kind === "original" && url.searchParams.has("download"));
  const isLike = kind === "like" && (method === "POST" || method === "DELETE");
  if (isLike) return Response.json({ liked: method === "POST", count: photo.likes + (method === "POST" ? 1 : 0) });
  if (kind === "like" && method === "GET") return Response.json({ names: SAMPLE_LIKERS.slice(0, photo.likes) });
  if (kind === "comments" && method === "GET") return Response.json({ comments: photo.comments.map((c, i) => ({ id: i + 1, ...c })) });
  if (kind === "comments" && method === "POST") {
    const body = await postedComment(request);
    if (body === null) return new Response(`Comments must be 1 to ${COMMENT_MAX} characters.`, { status: 400 });
    return Response.json({ id: photo.comments.length + 1, guest_name: DEMO_GUEST, body });
  }
  return notFound();
}
