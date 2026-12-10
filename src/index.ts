import { Hono } from "hono";
import { ICON_180_BASE64, ICON_512_BASE64 } from "./icons";
import { zipStream } from "./zip";
import { landingPage } from "./pages/landing";
import { HOST_MANIFEST_PATH, createEvent, hostHome, hostRoute, newEventForm, removePhoto } from "./host";
import { SLIDESHOW_PATH_PATTERN, slideshowRoute } from "./slideshow";
import { STYLES } from "./pages/styles";
import { loginPage, logout, sendLoginEmail, sessionEmail, verifyLogin } from "./auth";
import { APP_NAME, THEME_DARK, authPage, badRequest, escapeHtml, formatEventDate, html, installHead, notFound, photoCount } from "./html";
import {
  GUEST_COOKIE,
  GUEST_COOKIE_TTL_S,
  GUEST_NAME_MAX,
  accessRoute,
  actingName,
  findEvent,
  guestId,
  guestIdSetCookie,
} from "./access";
import {
  DIGEST_PATH_PATTERN,
  EXTEND_PATH_PATTERN,
  UNSUBSCRIBE_PATH_PATTERN,
  daysLeft,
  expirySheet,
  extendEvent,
  runDigests,
  runExpiry,
  subscribeDigest,
  unsubscribeDigest,
  type EventRow,
} from "./expiry";

export { formatEventDate } from "./html";
export { eventStats } from "./host";
export { expirySheet, formatExpiry, runDigests, runExpiry } from "./expiry";

const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
const EVENT_PATH_PATTERN = /^\/e\/([^/]+)(\/name|\/photos)?$/;
const PHOTO_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/delete$/;
const COMMENT_MAX = 500;
const ALBUM_NAME_MAX = 50;
const ALBUMS_PATH_PATTERN = /^\/e\/([^/]+)\/albums(?:\/(\d+)\/(rename|delete))?$/;
const COMMENTS_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments$/;
const COMMENT_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments\/(\d+)\/delete$/;
const STAR_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/star$/;
const LIKE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/like$/;
const PHOTO_FILE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/(thumb|original)$/;
const ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/photos\.zip$/;
const PHOTO_MAX_BYTES = 25 * 1024 * 1024;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);


const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
const ICON_PATHS: Record<string, { type: string; body: () => BodyInit }> = {
  "/icon.svg": { type: "image/svg+xml", body: () => ICON_SVG },
  "/icon-180.png": { type: "image/png", body: () => base64Bytes(ICON_180_BASE64) },
  "/icon-512.png": { type: "image/png", body: () => base64Bytes(ICON_512_BASE64) },
};

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

function manifestResponse(name: string, startUrl: string, scope: string): Response {
  const manifest = {
    name,
    short_name: name,
    display: "standalone",
    start_url: startUrl,
    scope,
    theme_color: THEME_DARK,
    background_color: THEME_DARK,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json" } });
}

async function eventManifest(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path);
}

function eventHead(title: string, token: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title>${installHead(`/e/${token}/manifest.webmanifest`)}${STYLES}</head>`;
}

function nameForm(event: EventRow, value: string, error: string, button: string, autofocus = false): string {
  return `<form method="post" action="/e/${event.share_token}/name">
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<label>Your name <input type="text" name="name" value="${escapeHtml(value)}" maxlength="${GUEST_NAME_MAX}" required autocomplete="name"${autofocus ? " autofocus" : ""}></label>
<button type="submit">${button}</button>
</form>`;
}

function namePrompt(event: EventRow, value = "", error = "", status = 200): Response {
  return authPage(event.name, `You're joining ${escapeHtml(event.name)}`, "Your name shows next to the photos you add", nameForm(event, value, error, "Continue", true), status, installHead(`/e/${event.share_token}/manifest.webmanifest`));
}

type PhotoRow = { pending: number; id: string; guest_name: string; album_id: number | null; likes: number; liked: number; mine: number; starred: number };
type AlbumRow = { id: number; name: string };

function deleteButton(hidden: boolean): string {
  return `<button type="button" id="delete" class="pill" aria-label="Delete photo"${hidden ? " hidden" : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>`;
}

const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4 7.3 4c2 0 3.7 1.1 4.7 2.8C13 5.1 14.7 4 16.7 4 20.3 4 22.2 7.6 21 10.8 19 15.6 12 20 12 20z"/></svg>';

function likeButton(liked: boolean, count: number): string {
  return `<button type="button" class="like" aria-pressed="${liked}" aria-label="Like">${HEART}<span class="n">${count}</span></button>`;
}

const STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';

function starButton(starred: boolean): string {
  return `<button type="button" class="star" aria-pressed="${starred}" aria-label="Highlight">${STAR}</button>`;
}

const PENDING_LABEL = '<small class="pending">Waiting for the host</small>';
const CHECK_BADGE = '<span class="check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';

function photoFigure(event: EventRow, photo: PhotoRow, isHost: boolean): string {
  return `<figure data-album="${photo.album_id ?? ""}"${photo.pending === 1 ? ' data-pending="1"' : ""}${photo.mine === 1 ? ' data-mine="1"' : ""}${photo.starred === 1 ? ' data-starred="1"' : ""}><button type="button" class="open" data-id="${photo.id}" data-name="${escapeHtml(photo.guest_name)}"><img src="/e/${event.share_token}/photos/${photo.id}/thumb" loading="lazy" alt="Photo by ${escapeHtml(photo.guest_name)}">${CHECK_BADGE}</button>${photo.pending === 1 ? PENDING_LABEL : ""}${likeButton(photo.liked === 1, photo.likes)}${isHost ? starButton(photo.starred === 1) : ""}</figure>`;
}

function counterDigits(n: number): string {
  return String(n).padStart(3, "0");
}

const SORTS = ["newest", "oldest", "liked"] as const;
type Sort = (typeof SORTS)[number];
const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

const SORT_LABELS: Record<Sort, string> = { newest: "Newest", oldest: "Oldest", liked: "Most liked" };
const FILTER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>';

async function eventPage(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
  const faces = await env.DB.prepare(
    "SELECT faces_enabled AS enabled, EXISTS (SELECT 1 FROM face_optins WHERE event_id = events.id AND guest_id = ?) AS opted FROM events WHERE id = ?",
  )
    .bind(gid, event.id)
    .first<{ enabled: number; opted: number }>();
  const facesOptIn =
    name && faces?.enabled === 1
      ? `<label class="switch-row" id="optin-row"><span>Find photos I'm in<small>Your face will be matched in this event's photos. Optional, and you can turn it off any time.</small></span><input type="checkbox" role="switch" id="optin-switch"${faces.opted === 1 ? " checked" : ""}></label>
<p id="optin-status" role="status"></p>`
      : "";
  const facesScript =
    name && faces?.enabled === 1
      ? `const optinSwitch = document.getElementById("optin-switch");
optinSwitch.addEventListener("change", async () => {
  const want = optinSwitch.checked;
  const status = document.getElementById("optin-status");
  status.textContent = "";
  const res = await fetch("/e/${event.share_token}/faces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin: want }) }).catch(() => null);
  if (res && res.ok) return;
  optinSwitch.checked = !want;
  status.textContent = "Couldn't save your choice. Try again.";
});`
      : "";
  const uploaders = (await env.DB.prepare("SELECT DISTINCT guest_name FROM photos WHERE event_id = ? AND (approved = 1 OR guest_id = ?) ORDER BY guest_name").bind(event.id, gid).all<{ guest_name: string }>()).results;
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, album_id, starred_at IS NOT NULL AS starred,
      (SELECT COUNT(*) FROM likes WHERE photo_id = photos.id) AS likes,
      EXISTS (SELECT 1 FROM likes WHERE photo_id = photos.id AND guest_name = ?) AS liked,
      COALESCE(guest_id = ?, 0) AS mine, approved = 0 AS pending
    FROM photos WHERE event_id = ? AND (approved = 1 OR guest_id = ?) AND (? = ''OR guest_name = ?) AND (? = 0 OR guest_id = ?) ORDER BY ${SORT_ORDER[sort]}`,
  )
    .bind(name, gid, event.id, gid, by, by, mine ? 1 : 0, gid)
    .all<PhotoRow>();
  const albums = (await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id).all<AlbumRow>()).results;
  const eventDate = formatEventDate(event.event_date);
  const welcome = await env.DB.prepare(
    "SELECT welcome_note AS note, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1) AS cover FROM events WHERE id = ?",
  )
    .bind(event.id)
    .first<{ note: string | null; cover: string | null }>();
  const cover = welcome?.cover ? `<img class="banner" src="/e/${event.share_token}/photos/${welcome.cover}/thumb" alt="">` : "";
  const note = welcome?.note
    ? `<div class="welcome" id="welcome"><p>${escapeHtml(welcome.note).replace(/\r?\n/g, "<br>")}</p><button type="button" id="welcome-dismiss" aria-label="Dismiss welcome note">×</button></div>`
    : "";
  const welcomeNote = JSON.stringify(welcome?.note ?? "").replace(/</g, "\\u003c");
  const left = daysLeft(event.expires_at);
  const hasPhotos = photos.results.length > 0 || mine || by !== "";
  return html(`${eventHead(event.name, event.share_token)}
<body class="event">
<header id="top">
<h1>${escapeHtml(event.name)}</h1>
<span id="counter" role="img" aria-label="${photoCount(photos.results.length)}">${counterDigits(photos.results.length)}</span>
<p id="dateline">${escapeHtml(eventDate)} · ${left.soon ? `<button type="button" id="days-left" class="soon" aria-haspopup="dialog">${left.text}</button>` : `<span id="days-left">${left.text}</span>`}</p>
<div class="actions">
${isHost ? `<a id="manage" href="/host/events/${event.id}">Manage</a>` : ""}
<button type="button" id="menu-btn" aria-haspopup="dialog">Menu</button>
</div>
</header>
<dialog id="menu-sheet" class="sheet" aria-label="Event menu">
<button type="button" id="select-toggle" class="secondary needs-photos"${hasPhotos ? "" : " hidden"}>Select</button>
<a id="download-all" class="menu-item needs-photos"${hasPhotos ? "" : " hidden"} href="/e/${event.share_token}/photos.zip" download>Download all</a>
${name ? `<button type="button" id="me" class="secondary" aria-label="Change name, now ${escapeHtml(name)}">Change name</button>` : `<button type="button" id="me" class="secondary" hidden>Change name</button>`}
<button type="button" id="menu-close" class="secondary">Close</button>
</dialog>
<dialog id="me-sheet" class="sheet" aria-labelledby="me-title">
<div class="sheet-header"><h2 id="me-title">Your name</h2><button type="button" id="me-close" class="text">Cancel</button></div>
<p class="hint">Your name shows next to the photos you add.</p>
${name ? nameForm(event, name, "", "Save") : ""}
${facesOptIn}
</dialog>
${expirySheet(event)}
${cover}${note}
<div id="toolbar">
<nav id="tabs" aria-label="Photos"${hasPhotos || albums.length ? "" : " hidden"}>
<button type="button" class="tab" data-album="" aria-pressed="true">All photos</button>
<button type="button" class="tab needs-photos" data-album="mine" aria-pressed="false"${hasPhotos ? "" : " hidden"}>Mine</button>
${photos.results.some((p) => p.starred === 1) ? '<button type="button" class="tab" data-album="starred" aria-pressed="false">Highlights</button>' : ""}
${albums.map((a) => `<button type="button" class="tab" data-album="${a.id}" aria-pressed="false">${escapeHtml(a.name)}</button>`).join("\n")}
</nav>
<button type="button" id="filter-btn" aria-haspopup="dialog" aria-label="Filter and sort"${hasPhotos || isHost ? "" : " hidden"}>${FILTER_ICON}</button>
</div>
<div id="chips">
${sort === "newest" ? "" : `<button type="button" class="chip" data-clear="sort" aria-label="Remove sort: ${SORT_LABELS[sort]}">${SORT_LABELS[sort]} ×</button>`}
${by === "" ? "" : `<button type="button" class="chip" data-clear="by" aria-label="Remove filter: photos by ${escapeHtml(by)}">By ${escapeHtml(by)} ×</button>`}
</div>
<dialog id="filter-sheet" class="sheet" aria-label="Filter and sort">
<form id="view" method="get">
<fieldset class="needs-photos"${hasPhotos ? "" : " hidden"}>
<legend>Sort photos</legend>
${SORTS.map((k) => `<label class="choice"><input type="radio" name="sort" value="${k}"${sort === k ? " checked" : ""}> ${SORT_LABELS[k]}</label>`).join("\n")}
</fieldset>
<fieldset${hasPhotos && uploaders.length ? "" : " hidden"}>
<legend>Photos by</legend>
<label class="choice"><input type="radio" name="by" value=""${by === "" ? " checked" : ""}> Everyone</label>
${uploaders.map((u) => `<label class="choice"><input type="radio" name="by" value="${escapeHtml(u.guest_name)}"${u.guest_name === by ? " checked" : ""}> ${escapeHtml(u.guest_name)}</label>`).join("\n")}
</fieldset>
</form>
${isHost ? `<div id="album-tools">
<button type="button" id="album-new" class="secondary">New album</button>
<button type="button" id="album-rename" class="secondary" hidden>Rename album</button>
<button type="button" id="album-delete" class="secondary" hidden>Delete album</button>
</div>` : ""}
<button type="button" id="filter-close" class="secondary">Close</button>
</dialog>
${isHost && albums.length ? `<dialog id="album-sheet" class="sheet" aria-label="Add to album">
<h2>Add to</h2>
<label class="choice"><input type="radio" name="upload-album" value=""> All photos</label>
${albums.map((a) => `<label class="choice"><input type="radio" name="upload-album" value="${a.id}"> ${escapeHtml(a.name)}</label>`).join("\n")}
<button type="button" id="album-go">Choose photos</button>
<button type="button" id="album-cancel" class="secondary">Cancel</button>
</dialog>` : ""}
<p id="highlights-note" class="hint" hidden>Highlights are photos picked by the host.</p>
<button type="button" id="new-photos" class="secondary" hidden></button>
<div id="grid">
${photos.results.map((p) => photoFigure(event, p, isHost)).join("\n")}
</div>
<p id="empty"${photos.results.length ? " hidden" : ""}>Add the first photo</p>
<form id="digest" class="card" hidden>
<label for="digest-email">Email me when new photos are added</label>
<div class="row"><input type="email" id="digest-email" required autocomplete="email" maxlength="254"><button type="submit">Notify me</button></div>
<p id="digest-status" role="status"></p>
</form>
<dialog id="viewer" aria-label="Photo">
<div class="col">
<button type="button" id="close" class="round" aria-label="Close">×</button>
<div id="stage">
<img id="full" alt="" draggable="false">
</div>
<button type="button" id="prev" class="step" aria-label="Previous photo">‹</button>
<button type="button" id="next" class="step" aria-label="Next photo">›</button>
<div id="comments-scrim" hidden></div>
<section id="comments-panel" role="dialog" aria-label="Comments">
<div class="panel-head">
<h2>Comments <span id="comment-count">0</span></h2>
<button type="button" id="comments-close" class="secondary" aria-label="Close comments">×</button>
</div>
<div id="comments"></div>
<form id="comment-form">
<input type="text" id="comment-input" maxlength="${COMMENT_MAX}" placeholder="Add a comment…" aria-label="Add a comment" required>
<button type="submit">Post</button>
</form>
</section>
<p id="highlight-note" role="status"></p>
<div id="viewer-bar">
<div class="info">
<span id="who"></span>
<div class="actions">
<button type="button" id="comments-btn" class="pill" aria-label="Comments"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg><span class="n" id="comments-btn-count">0</span></button>
<button type="button" id="like-full" class="pill like" aria-pressed="false" aria-label="Like">${HEART}<span class="n">0</span></button>
${isHost ? `<button type="button" id="star-full" class="pill star" aria-pressed="false">${STAR}<span id="star-label">Highlight</span></button>` : ""}
${deleteButton(!isHost)}
<a id="download" class="pill" href="#" download aria-label="Download"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg></a>
</div>
</div>
</div>
</div>
<dialog id="delete-sheet" aria-labelledby="delete-title">
<button type="button" id="delete-x" class="sheet-x" aria-label="Close">×</button>
<p id="delete-title"></p>
<button type="button" id="delete-confirm" class="danger">Delete</button>
<button type="button" id="delete-cancel" class="secondary">Cancel</button>
</dialog>
</dialog>
<div id="selectbar" hidden>
<span id="selected-count">0 selected</span>
<button type="button" id="selected-download" disabled>Download</button>
<button type="button" id="selected-share" class="secondary" hidden>Share</button>
</div>
<dialog id="name-sheet" class="sheet" aria-labelledby="name-title">
<form id="name-form" method="post" action="/e/${event.share_token}/name">
<div class="sheet-header"><h2 id="name-title">Who's taking these?</h2><button type="button" id="name-close" class="text">Cancel</button></div>
<p class="hint">Your name shows next to the photos you add.</p>
<p id="name-error" class="error" role="alert" hidden></p>
<label>Your name <input type="text" id="name-input" name="name" maxlength="${GUEST_NAME_MAX}" required autocomplete="name" autofocus></label>
<button type="submit">Save</button>
</form>
</dialog>
<dialog id="upload-sheet" class="sheet" aria-labelledby="upload-title">
<h2 id="upload-title">Some photos didn't upload</h2>
<ul id="failed"></ul>
<button type="button" id="upload-close" class="secondary">Close</button>
</dialog>
<div id="flash" aria-hidden="true"></div>
<div id="bar">
<div id="progress">
<p id="status" role="status" hidden></p>
</div>
<input type="file" id="pick" accept="image/*" multiple hidden>
<button type="button" id="add" aria-label="Add photos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M12 10.5v6M9 13.5h6"/></svg></button>
</div>
<script>
const IS_HOST = ${isHost};
let GUEST = ${JSON.stringify(name).replace(/</g, "\\u003c")};
const SORT = ${JSON.stringify(sort)};
const BY = ${JSON.stringify(by).replace(/</g, "\\u003c")};
const MINE = ${mine};
const EVENT_DATE = ${JSON.stringify(eventDate).replace(/</g, "\\u003c")};
const expirySheet = document.getElementById("expiry-sheet");
if (expirySheet) {
  document.getElementById("days-left").addEventListener("click", () => expirySheet.showModal());
  document.getElementById("expiry-close").addEventListener("click", () => expirySheet.close());
  document.getElementById("expiry-download").addEventListener("click", () => expirySheet.close());
}
const welcomeCard = document.getElementById("welcome");
if (welcomeCard) {
  const key = "welcome-dismissed-${event.share_token}";
  welcomeCard.hidden = localStorage.getItem(key) === ${welcomeNote};
  document.getElementById("welcome-dismiss").addEventListener("click", () => { localStorage.setItem(key, ${welcomeNote}); welcomeCard.hidden = true; });
}
const meSheet = document.getElementById("me-sheet");
const meButton = document.getElementById("me");
const ME_OPEN_KEY = "open-me-${event.share_token}";
const menuSheet = document.getElementById("menu-sheet");
document.getElementById("menu-btn").addEventListener("click", () => menuSheet.showModal());
document.getElementById("menu-close").addEventListener("click", () => menuSheet.close());
document.getElementById("download-all").addEventListener("click", () => menuSheet.close());
const topBand = document.getElementById("top");
function syncBand() {
  const collapsed = topBand.classList.contains("compact");
  if (!collapsed && scrollY > 80) topBand.classList.add("compact");
  else if (collapsed && scrollY < 8) topBand.classList.remove("compact");
}
addEventListener("scroll", syncBand, { passive: true });
syncBand();
meButton.addEventListener("click", () => {
  menuSheet.close();
  if (meSheet.querySelector("form")) { meSheet.showModal(); return; }
  sessionStorage.setItem(ME_OPEN_KEY, "1");
  location.reload();
});
if (sessionStorage.getItem(ME_OPEN_KEY) && meSheet.querySelector("form")) {
  sessionStorage.removeItem(ME_OPEN_KEY);
  meSheet.showModal();
}
document.getElementById("me-close").addEventListener("click", () => meSheet.close());
const grid = document.getElementById("grid");
const tabs = [...document.querySelectorAll("#tabs .tab")];
const filterSheet = document.getElementById("filter-sheet");
let activeAlbum = "";
let uploadAlbum = "";
function isPressed(t) {
  if (t.dataset.album === "mine") return activeAlbum === "" && MINE;
  if (t.dataset.album === "") return activeAlbum === "" && !MINE;
  return t.dataset.album === activeAlbum;
}
function selectAlbum(id) {
  activeAlbum = tabs.some((t) => t.dataset.album === id && id !== "mine") ? id : "";
  for (const t of tabs) t.setAttribute("aria-pressed", String(isPressed(t)));
  for (const f of grid.children) f.hidden = activeAlbum === "starred" ? f.dataset.starred !== "1" : activeAlbum !== "" && f.dataset.album !== activeAlbum;
  document.getElementById("highlights-note").hidden = activeAlbum !== "starred";
  uploadAlbum = /^[0-9]+$/.test(activeAlbum) ? activeAlbum : "";
  for (const b of document.querySelectorAll("#album-rename, #album-delete")) b.hidden = uploadAlbum === "";
  history.replaceState(null, "", activeAlbum ? "#album-" + activeAlbum : location.pathname + location.search);
  tabs.find(isPressed)?.scrollIntoView({ inline: "nearest", block: "nearest" });
  updateCount();
}
function setView(changes) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  }
  url.hash = "";
  location.href = url;
}
for (const input of document.querySelectorAll("#view input")) input.addEventListener("change", () => setView({ [input.name]: input.value }));
for (const chip of document.querySelectorAll("#chips .chip")) chip.addEventListener("click", () => setView({ [chip.dataset.clear]: "" }));
document.getElementById("filter-btn").addEventListener("click", () => filterSheet.showModal());
document.getElementById("filter-close").addEventListener("click", () => filterSheet.close());
function onTab(t) {
  const wantsMine = t.dataset.album === "mine";
  const isAll = t.dataset.album === "";
  if (wantsMine && !MINE) { setView({ mine: "1" }); return; }
  if (isAll && MINE) { setView({ mine: "" }); return; }
  selectAlbum(wantsMine ? "" : t.dataset.album);
}
for (const t of tabs) t.addEventListener("click", () => onTab(t));
function syncStarTab() {
  const has = grid.querySelector("figure[data-starred]") !== null;
  const tab = tabs.find((t) => t.dataset.album === "starred");
  if (has && !tab) {
    const added = document.createElement("button");
    added.type = "button";
    added.className = "tab";
    added.dataset.album = "starred";
    added.setAttribute("aria-pressed", "false");
    added.textContent = "Highlights";
    added.addEventListener("click", () => onTab(added));
    tabs[1].after(added);
    tabs.splice(2, 0, added);
  } else if (!has && tab) {
    if (activeAlbum === "starred") selectAlbum("");
    tab.remove();
    tabs.splice(tabs.indexOf(tab), 1);
  }
}
async function albumRequest(path, name) {
  const res = await fetch("/e/${event.share_token}/albums" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
  if (!res.ok) { alert((await res.text()) || "Couldn't save the album."); return null; }
  return res;
}
document.getElementById("album-new")?.addEventListener("click", async () => {
  const name = prompt("Album name");
  if (!name) return;
  const res = await albumRequest("", name);
  if (!res) return;
  history.replaceState(null, "", "#album-" + (await res.json()).id);
  location.reload();
});
document.getElementById("album-rename")?.addEventListener("click", async () => {
  const current = tabs.find((t) => t.dataset.album === activeAlbum);
  const name = prompt("New album name", current.textContent);
  if (name && (await albumRequest("/" + activeAlbum + "/rename", name))) location.reload();
});
document.getElementById("album-delete")?.addEventListener("click", async () => {
  if (!confirm("Delete this album? Its photos stay in All photos.")) return;
  const res = await fetch("/e/${event.share_token}/albums/" + activeAlbum + "/delete", { method: "POST" });
  if (!res.ok) { alert("Couldn't delete the album."); return; }
  history.replaceState(null, "", location.pathname + location.search);
  location.reload();
});
const counter = document.getElementById("counter");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;
let shown = Number(counter.textContent);
let rolling = 0;
function showCounter(n) {
  shown = n;
  counter.textContent = String(n).padStart(3, "0");
  counter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
}
function setCounter(n) {
  clearInterval(rolling);
  if (REDUCED_MOTION.matches || n <= shown || n - shown > COUNTER_MAX_STEPS) { showCounter(n); return; }
  rolling = setInterval(() => {
    showCounter(shown + 1);
    if (shown >= n) clearInterval(rolling);
  }, COUNTER_STEP_MS);
}
function updateCount() {
  const n = [...grid.children].filter((f) => !f.hidden && !f.classList.contains("uploading")).length;
  setCounter(n);
  document.getElementById("empty").hidden = n > 0;
  const any = [...grid.children].some((f) => !f.classList.contains("uploading")) || MINE || BY !== "";
  for (const el of document.querySelectorAll(".needs-photos")) el.hidden = !any;
  document.getElementById("filter-btn").hidden = !any && !IS_HOST;
  const hasAlbumTab = !!document.querySelector('#tabs .tab[data-album]:not([data-album=""]):not([data-album="mine"])');
  document.getElementById("tabs").hidden = !any && !hasAlbumTab;
}
function addPhoto(id, pending, tile, name = GUEST, mine = true) {
  const figure = document.createElement("figure");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "open";
  button.dataset.id = id;
  const img = document.createElement("img");
  img.src = "/e/${event.share_token}/photos/" + id + "/thumb";
  img.alt = "Photo by " + name;
  button.append(img);
  button.insertAdjacentHTML("beforeend", ${JSON.stringify(CHECK_BADGE)});
  if (document.body.classList.contains("selecting")) button.setAttribute("aria-pressed", "false");
  button.dataset.name = name;
  figure.dataset.album = mine ? uploadAlbum : "";
  if (mine) figure.dataset.mine = "1";
  figure.hidden = activeAlbum === "starred" || (activeAlbum !== "" && figure.dataset.album !== activeAlbum) || (BY !== "" && BY !== name);
  figure.append(button);
  if (pending) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(PENDING_LABEL)});
  figure.insertAdjacentHTML("beforeend", ${JSON.stringify(likeButton(false, 0))});
  if (IS_HOST) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(starButton(false))});
  if (tile) tile.replaceWith(figure);
  else if (SORT === "oldest") grid.append(figure); else grid.prepend(figure);
  figure.classList.add("arrived");
  updateCount();
}
const NEW_PHOTOS_CHECK_MS = 15000;
const newPhotosButton = document.getElementById("new-photos");
let waitingPhotos = [];
async function checkNewPhotos() {
  if (document.hidden || MINE) return;
  const res = await fetch("/e/${event.share_token}/slideshow/photos").catch(() => null);
  if (!res || !res.ok) return;
  const known = new Set([...grid.querySelectorAll("button.open")].map((b) => b.dataset.id));
  waitingPhotos = (await res.json()).photos.filter((p) => !known.has(p.id) && (BY === "" || p.name === BY));
  newPhotosButton.hidden = waitingPhotos.length === 0;
  newPhotosButton.textContent = waitingPhotos.length === 1 ? "1 new photo" : waitingPhotos.length + " new photos";
}
newPhotosButton.addEventListener("click", () => {
  for (const p of waitingPhotos) addPhoto(p.id, false, null, p.name, false);
  waitingPhotos = [];
  newPhotosButton.hidden = true;
});
setInterval(checkNewPhotos, NEW_PHOTOS_CHECK_MS);
document.addEventListener("visibilitychange", checkNewPhotos);
const SWIPE_DISTANCE = 50;
const viewer = document.getElementById("viewer");
let opener = null;
const full = document.getElementById("full");
let current = null;
function show(button) {
  if (!button) return;
  current = button;
  const base = "/e/${event.share_token}/photos/" + button.dataset.id + "/original";
  full.src = base;
  full.alt = button.querySelector("img").alt;
  document.getElementById("who").textContent = button.dataset.name;
  document.getElementById("delete").hidden = !IS_HOST && button.closest("figure").dataset.mine !== "1";
  document.getElementById("download").href = base + "?download=1";
  const figure = button.closest("figure");
  document.getElementById("prev").hidden = !neighbour(figure, "previousElementSibling");
  document.getElementById("next").hidden = !neighbour(figure, "nextElementSibling");
  syncLike();
  syncStar();
  loadComments();
}
async function loadComments() {
  const box = document.getElementById("comments");
  const id = current.dataset.id;
  box.replaceChildren();
  const res = await fetch(commentsUrl(id));
  if (!res.ok || current.dataset.id !== id) return;
  for (const c of (await res.json()).comments) box.append(commentRow(id, c));
  syncCommentCount();
}
function syncCommentCount() {
  const n = document.getElementById("comments").children.length;
  document.getElementById("comment-count").textContent = n;
  document.getElementById("comments-btn-count").textContent = n;
  document.getElementById("comments-btn").setAttribute("aria-label", "Comments, " + n);
}
const WIDE = matchMedia("(min-width: 900px)");
const commentsPanel = document.getElementById("comments-panel");
const commentsScrim = document.getElementById("comments-scrim");
const commentsBtn = document.getElementById("comments-btn");
function commentsOpen() { return commentsPanel.classList.contains("open"); }
function openComments() {
  commentsPanel.classList.add("open");
  commentsScrim.hidden = false;
  document.getElementById("comment-input").focus();
}
function closeComments() {
  if (!commentsOpen()) return;
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  commentsBtn.focus();
}
commentsBtn.addEventListener("click", openComments);
commentsScrim.addEventListener("click", closeComments);
document.getElementById("comments-close").addEventListener("click", closeComments);
let commentsStartY = null;
commentsPanel.addEventListener("pointerdown", (e) => { commentsStartY = e.clientY; });
commentsPanel.addEventListener("pointerup", (e) => {
  if (commentsStartY !== null && e.clientY - commentsStartY > SWIPE_DISTANCE) closeComments();
  commentsStartY = null;
});
commentsPanel.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || WIDE.matches) return;
  const stops = [...commentsPanel.querySelectorAll("input, button")].filter((el) => !el.disabled);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
viewer.addEventListener("cancel", (e) => {
  if (!commentsOpen() || WIDE.matches) return;
  e.preventDefault();
  closeComments();
});
WIDE.addEventListener("change", () => { if (WIDE.matches) { commentsPanel.classList.remove("open"); commentsScrim.hidden = true; } });
function commentsUrl(id) { return "/e/${event.share_token}/photos/" + id + "/comments"; }
function commentRow(photoId, c) {
  const row = document.createElement("p");
  const by = document.createElement("span");
  by.className = "by";
  by.textContent = c.guest_name;
  row.append(by, document.createTextNode(c.body));
  if (IS_HOST) {
    const del = document.createElement("button");
    del.type = "button";
    del.className = "secondary";
    del.textContent = "Delete";
    del.setAttribute("aria-label", "Delete comment");
    del.addEventListener("click", async () => {
      const res = await fetch(commentsUrl(photoId) + "/" + c.id + "/delete", { method: "POST" });
      if (res.ok) { row.remove(); syncCommentCount(); }
    });
    row.append(del);
  }
  return row;
}
document.getElementById("comment-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("comment-input");
  const id = current.dataset.id;
  const res = await fetch(commentsUrl(id), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: input.value }) });
  if (!res.ok) { alert("Couldn't post the comment."); return; }
  input.value = "";
  if (current.dataset.id === id) { document.getElementById("comments").append(commentRow(id, await res.json())); syncCommentCount(); }
});
function syncLike() {
  const src = current.closest("figure").querySelector("button.like");
  const dst = document.getElementById("like-full");
  dst.setAttribute("aria-pressed", src.getAttribute("aria-pressed"));
  dst.querySelector(".n").textContent = src.querySelector(".n").textContent;
}
function syncStar() {
  const dst = document.getElementById("star-full");
  if (!dst) return;
  const starred = current.closest("figure").dataset.starred === "1";
  dst.setAttribute("aria-pressed", String(starred));
  document.getElementById("star-label").textContent = starred ? "Highlighted" : "Highlight";
}
const HIGHLIGHT_NOTE_KEY = "highlight-note-${event.share_token}";
function announceFirstHighlight() {
  if (localStorage.getItem(HIGHLIGHT_NOTE_KEY)) return;
  localStorage.setItem(HIGHLIGHT_NOTE_KEY, "1");
  const note = document.getElementById("highlight-note");
  note.textContent = "Added to Highlights. Everyone at the event can see these.";
  note.classList.add("show");
  setTimeout(() => note.classList.remove("show"), 4000);
}
async function toggleStar(figure) {
  const button = figure.querySelector("button.star");
  const id = figure.querySelector("button.open").dataset.id;
  const starred = figure.dataset.starred !== "1";
  const res = await fetch("/e/${event.share_token}/photos/" + id + "/star", { method: starred ? "POST" : "DELETE" });
  if (!res.ok) return;
  if (starred) figure.dataset.starred = "1"; else delete figure.dataset.starred;
  button.setAttribute("aria-pressed", String(starred));
  if (starred) announceFirstHighlight();
  if (current && current.closest("figure") === figure) syncStar();
  if (activeAlbum === "starred") figure.hidden = !starred;
  syncStarTab();
  updateCount();
}
document.getElementById("star-full")?.addEventListener("click", () => toggleStar(current.closest("figure")));
async function toggleLike(figure) {
  const button = figure.querySelector("button.like");
  const id = figure.querySelector("button.open").dataset.id;
  const liked = button.getAttribute("aria-pressed") !== "true";
  const res = await fetch("/e/${event.share_token}/photos/" + id + "/like", { method: liked ? "POST" : "DELETE" });
  if (!res.ok) return;
  const data = await res.json();
  button.setAttribute("aria-pressed", String(data.liked));
  button.querySelector(".n").textContent = data.count;
  if (current && current.closest("figure") === figure) syncLike();
}
document.getElementById("like-full").addEventListener("click", () => toggleLike(current.closest("figure")));
const SELECTION_MAX = ${SELECTION_MAX};
const SHARE_MAX = 10;
const selectBar = document.getElementById("selectbar");
const selectToggle = document.getElementById("select-toggle");
const shareButton = document.getElementById("selected-share");
const canShareFiles = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }));
function selectedIds() { return [...grid.querySelectorAll("figure.selected button.open")].map((b) => b.dataset.id); }
function syncSelection() {
  const n = selectedIds().length;
  document.getElementById("selected-count").textContent = n + " selected";
  document.getElementById("selected-download").disabled = n === 0;
  shareButton.hidden = !canShareFiles || n === 0 || n > SHARE_MAX;
}
selectToggle.addEventListener("click", () => {
  const on = !document.body.classList.contains("selecting");
  document.body.classList.toggle("selecting", on);
  selectBar.hidden = !on;
  selectToggle.textContent = on ? "Cancel" : "Select";
  menuSheet.close();
  for (const b of grid.querySelectorAll("button.open")) {
    if (on) b.setAttribute("aria-pressed", "false"); else b.removeAttribute("aria-pressed");
  }
  if (!on) for (const f of grid.querySelectorAll("figure.selected")) f.classList.remove("selected");
  syncSelection();
});
document.getElementById("selected-download").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = "/e/${event.share_token}/photos.zip?ids=" + selectedIds().join(",");
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
});
shareButton.addEventListener("click", async () => {
  try {
    const files = await Promise.all(selectedIds().map(async (id) => {
      const blob = await (await fetch("/e/${event.share_token}/photos/" + id + "/original")).blob();
      return new File([blob], id.slice(0, 8) + "." + (blob.type.split("/")[1] || "jpg"), { type: blob.type });
    }));
    await navigator.share({ files });
  } catch {}
});
grid.addEventListener("click", (e) => {
  if (document.body.classList.contains("selecting")) {
    const figure = e.target.closest("figure");
    if (!figure) return;
    if (!figure.classList.contains("selected") && selectedIds().length >= SELECTION_MAX) { alert("You can select up to " + SELECTION_MAX + " photos at a time."); return; }
    const isSelected = figure.classList.toggle("selected");
    figure.querySelector("button.open").setAttribute("aria-pressed", String(isSelected));
    syncSelection();
    return;
  }
  const star = e.target.closest("button.star");
  if (star) { toggleStar(star.closest("figure")); return; }
  const like = e.target.closest("button.like");
  if (like) { toggleLike(like.closest("figure")); return; }
  const button = e.target.closest("button.open");
  if (!button) return;
  opener = button;
  show(button);
  viewer.showModal();
  revealBar();
});
const deleteSheet = document.getElementById("delete-sheet");
document.getElementById("delete").addEventListener("click", () => {
  document.getElementById("delete-title").textContent = IS_HOST ? "Delete this photo for everyone? This can't be undone." : "Delete your photo? This can't be undone.";
  deleteSheet.showModal();
});
document.getElementById("delete-cancel").addEventListener("click", () => deleteSheet.close());
document.getElementById("delete-x").addEventListener("click", () => deleteSheet.close());
deleteSheet.addEventListener("click", (e) => { if (e.target === deleteSheet) deleteSheet.close(); });
let sheetStartY = null;
deleteSheet.addEventListener("pointerdown", (e) => { sheetStartY = e.clientY; });
deleteSheet.addEventListener("pointerup", (e) => {
  if (sheetStartY !== null && e.clientY - sheetStartY >= SWIPE_DISTANCE) deleteSheet.close();
  sheetStartY = null;
});
document.getElementById("delete-confirm").addEventListener("click", async () => {
  const res = await fetch("/e/${event.share_token}/photos/" + current.dataset.id + "/delete", { method: "POST" });
  if (!res.ok) { alert("Couldn't delete the photo."); return; }
  const figure = current.closest("figure");
  opener = neighbour(figure, "nextElementSibling") || neighbour(figure, "previousElementSibling") || document.getElementById("add");
  figure.remove();
  deleteSheet.close();
  viewer.close();
  updateCount();
});
function neighbour(figure, key) {
  let f = figure[key];
  while (f?.hidden) f = f[key];
  return f?.querySelector("button.open");
}
document.getElementById("prev").addEventListener("click", () => show(neighbour(current.closest("figure"), "previousElementSibling")));
document.getElementById("next").addEventListener("click", () => show(neighbour(current.closest("figure"), "nextElementSibling")));
document.getElementById("close").addEventListener("click", () => viewer.close());
selectAlbum(location.hash.startsWith("#album-") ? location.hash.slice(7) : "");
const stage = document.getElementById("stage");
let swipeStart = null;
stage.addEventListener("pointerdown", (e) => { swipeStart = { x: e.clientX, y: e.clientY }; });
stage.addEventListener("pointercancel", () => { swipeStart = null; });
stage.addEventListener("pointerup", (e) => {
  if (!swipeStart) return;
  const dx = e.clientX - swipeStart.x;
  const dy = e.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) document.getElementById(dx < 0 ? "next" : "prev").click();
  else if (dy >= SWIPE_DISTANCE && dy > Math.abs(dx)) viewer.close();
  else revealBar();
});
viewer.addEventListener("close", () => {
  full.removeAttribute("src");
  clearTimeout(barTimer);
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  opener?.focus();
});
const BAR_HIDE_MS = 3000;
const viewerBar = document.getElementById("viewer-bar");
let barTimer = 0;
let barHovered = false;
function revealBar() {
  viewer.classList.remove("bar-away");
  viewerBar.classList.remove("away");
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    const hasFocus = viewerBar.contains(document.activeElement) || commentsPanel.contains(document.activeElement);
    if (barHovered || hasFocus || deleteSheet.open || commentsOpen()) { revealBar(); return; }
    viewer.classList.add("bar-away");
    viewerBar.classList.add("away");
  }, BAR_HIDE_MS);
}
viewerBar.addEventListener("pointerenter", () => { barHovered = true; revealBar(); });
viewerBar.addEventListener("pointerleave", () => { barHovered = false; revealBar(); });
for (const part of [viewerBar, commentsPanel]) {
  part.addEventListener("focusin", revealBar);
  part.addEventListener("focusout", revealBar);
}
document.getElementById("comments").addEventListener("scroll", revealBar);
viewerBar.addEventListener("click", revealBar);
viewer.addEventListener("keydown", (e) => {
  if (deleteSheet.open || e.target.matches("input")) return;
  if (e.key === "ArrowRight") document.getElementById("next").click();
  else if (e.key === "ArrowLeft") document.getElementById("prev").click();
  else return;
  revealBar();
});
const THUMB_SIZE = 400;
${facesScript}
let digestDone = false;
const digestForm = document.getElementById("digest");
digestForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const note = document.getElementById("digest-status");
  const res = await fetch("/e/${event.share_token}/digest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: document.getElementById("digest-email").value }) });
  if (!res.ok) { note.textContent = "Please check the email address and try again."; return; }
  digestDone = true;
  digestForm.innerHTML = "<p role='status'>Thanks! We'll email you at most once a day.</p>";
});
const status = document.getElementById("status");
const albumSheet = document.getElementById("album-sheet");
albumSheet?.querySelector("#album-go").addEventListener("click", () => { uploadAlbum = albumSheet.querySelector("input:checked").value; albumSheet.close(); pick.click(); });
albumSheet?.querySelector("#album-cancel").addEventListener("click", () => albumSheet.close());
const pick = document.getElementById("pick");
const flash = document.getElementById("flash");
const shutter = document.getElementById("add");
const nameSheet = document.getElementById("name-sheet");
const nameForm = document.getElementById("name-form");
const nameInput = document.getElementById("name-input");
const nameError = document.getElementById("name-error");
const uploadSheet = document.getElementById("upload-sheet");
const failedList = document.getElementById("failed");
const SWIPE_CLOSE = 60;
for (const sheet of document.querySelectorAll("dialog.sheet")) {
  let startY = null;
  if (!sheet.querySelector(".sheet-header")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "sheet-x";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.addEventListener("click", () => sheet.close());
    sheet.prepend(x);
  }
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener("pointerdown", (e) => { startY = e.clientY; });
  sheet.addEventListener("pointerup", (e) => {
    if (startY !== null && e.clientY - startY > SWIPE_CLOSE) sheet.close();
    startY = null;
  });
  sheet.addEventListener("pointercancel", () => { startY = null; });
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll("input, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
  });
  sheet.addEventListener("close", () => (sheet === meSheet ? document.getElementById("menu-btn") : shutter).focus());
}
document.getElementById("name-close").addEventListener("click", () => nameSheet.close());
shutter.addEventListener("click", () => {
  if (GUEST && albumSheet) { for (const r of albumSheet.querySelectorAll("input")) r.checked = r.value === uploadAlbum; albumSheet.showModal(); return; }
  if (GUEST) { pick.click(); return; }
  nameError.hidden = true;
  nameSheet.showModal();
});
nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = nameInput.value.trim();
  const problem = !value ? "Please enter your name." : value.length > ${GUEST_NAME_MAX} ? "Your name must be ${GUEST_NAME_MAX} characters or fewer." : "";
  nameError.hidden = !problem;
  nameError.textContent = problem;
  if (problem) return;
  document.cookie = "${GUEST_COOKIE}=" + encodeURIComponent(value) + "; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax";
  GUEST = value;
  meButton.textContent = [...value][0];
  meButton.setAttribute("aria-label", "Change name, now " + value);
  meButton.hidden = false;
  nameSheet.close();
  pick.click();
});
let queue = Promise.resolve();
let total = 0;
let finished = 0;
let failed = 0;
function showStatus() {
  status.hidden = false;
  if (finished < total) status.textContent = "Uploading " + (finished + 1) + " of " + total;
  else status.textContent = failed ? failed + " failed. Tap Retry." : "All " + total + " uploaded";
}
const UNSENT_STORE = "unsent";
function openUnsentDb() {
  return new Promise((resolve) => {
    if (!window.indexedDB) { resolve(null); return; }
    const req = indexedDB.open("photo-app-unsent", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(UNSENT_STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}
const unsentDb = openUnsentDb();
async function unsentRequest(mode, act) {
  const db = await unsentDb;
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(UNSENT_STORE, mode);
      const req = act(tx.objectStore(UNSENT_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch (err) { resolve(undefined); }
  });
}
function saveUnsent(file, album) {
  return unsentRequest("readwrite", (s) => s.add({ token: "${event.share_token}", file, album }));
}
function forgetUnsent(id) {
  if (id === undefined) return;
  unsentRequest("readwrite", (s) => s.delete(id));
}
function run(file, tile, id, album) {
  queue = queue.then(async () => {
    const ok = await upload(file, tile, id, album);
    finished++;
    if (!ok) failed++;
    showStatus();
    if (finished === total && failed && !uploadSheet.open) uploadSheet.showModal();
  });
}
const SVG_NS = "http://www.w3.org/2000/svg";
function uploadTile(file, album) {
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.album = album;
  const frame = document.createElement("div");
  const img = document.createElement("img");
  img.alt = "";
  img.src = URL.createObjectURL(file);
  img.addEventListener("load", () => URL.revokeObjectURL(img.src), { once: true });
  const ring = document.createElementNS(SVG_NS, "svg");
  ring.setAttribute("viewBox", "0 0 36 36");
  ring.setAttribute("role", "progressbar");
  ring.setAttribute("aria-label", "Uploading " + file.name);
  const circle = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of [["cx", "18"], ["cy", "18"], ["r", "15"], ["pathLength", "100"], ["stroke-dasharray", "0 100"]]) circle.setAttribute(k, v);
  ring.append(circle);
  frame.append(img, ring);
  tile.append(frame);
  tile.progress = (pct) => { circle.setAttribute("stroke-dasharray", pct + " " + (100 - pct)); ring.setAttribute("aria-valuenow", String(pct)); };
  grid.prepend(tile);
  return tile;
}
pick.addEventListener("change", (e) => {
  if (finished === total) { total = 0; finished = 0; failed = 0; }
  const files = [...e.target.files];
  if (files.length && !REDUCED_MOTION.matches) { flash.classList.add("on"); setTimeout(() => flash.classList.remove("on"), 120); }
  total += files.length;
  showStatus();
  const album = uploadAlbum;
  for (const file of files) {
    const tile = uploadTile(file, album);
    saveUnsent(file, album).then((id) => run(file, tile, id, album));
  }
  e.target.value = "";
});
function drawJpeg(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion failed"))), "image/jpeg", quality));
}
function isHeic(file) {
  return /^image\\/hei[cf]$/.test(file.type) || /\\.hei[cf]$/i.test(file.name);
}
async function prepare(file) {
  const bitmap = await createImageBitmap(file);
  const thumb = await drawJpeg(bitmap, THUMB_SIZE, 0.8);
  if (!isHeic(file)) return { original: file, originalName: file.name, thumb };
  const original = await drawJpeg(bitmap, Infinity, 0.92);
  return { original, originalName: file.name.replace(/\\.[^.]*$/, "") + ".jpg", thumb };
}
async function upload(file, tile, id, album) {
  try {
    if (!file.type.startsWith("image/")) throw new Error("not an image");
    if (file.size > ${PHOTO_MAX_BYTES}) throw new Error("over 25 MB");
    const body = new FormData();
    const prepared = await prepare(file);
    body.append("original", prepared.original, prepared.originalName);
    body.append("album", album);
    body.append("thumb", prepared.thumb, "thumb.jpg");
    const saved = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/e/${event.share_token}/photos");
      xhr.upload.onprogress = (p) => {
        if (p.lengthComputable) tile.progress(Math.round((p.loaded / p.total) * 100));
      };
      xhr.onload = () => (xhr.status === 201 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText || "upload failed")));
      xhr.onerror = () => reject(new Error("network error"));
      xhr.send(body);
    });
    forgetUnsent(id);
    addPhoto(saved.id, saved.pending, tile);
    if (!digestDone) document.getElementById("digest").hidden = false;
    return true;
  } catch (err) {
    tile.remove();
    updateCount();
    listUnsent(file, id, album, "didn't upload (" + err.message + ")");
    return false;
  }
}
function listUnsent(file, id, album, reason) {
  const item = document.createElement("li");
  const message = document.createElement("p");
  message.textContent = file.name + " " + reason;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry";
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "secondary";
  dismiss.textContent = "Dismiss";
  const leave = () => {
    item.remove();
    if (!failedList.children.length) uploadSheet.close();
    failed--;
    finished--;
  };
  retry.addEventListener("click", () => {
    leave();
    showStatus();
    run(file, uploadTile(file, album), id, album);
  });
  dismiss.addEventListener("click", () => {
    leave();
    total--;
    forgetUnsent(id);
    showStatus();
  });
  item.append(message, retry, dismiss);
  failedList.append(item);
}
(async () => {
  const stored = (await unsentRequest("readonly", (s) => s.getAll())) || [];
  const mine = stored.filter((entry) => entry.token === "${event.share_token}");
  if (!mine.length) return;
  for (const entry of mine) {
    total++;
    finished++;
    failed++;
    listUnsent(entry.file, entry.id, entry.album, "wasn't sent");
  }
  showStatus();
  uploadSheet.showModal();
})();
document.getElementById("upload-close").addEventListener("click", () => uploadSheet.close());
</script>
</body>
</html>`);
}

async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = (await actingName(request, env, event)) ?? "";
    const params = new URL(request.url).searchParams;
    const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
    const by = params.get("by") ?? "";
    const existing = guestId(request, token);
    const gid = existing ?? crypto.randomUUID();
    const page = await eventPage(event, name, (await sessionEmail(request, env)) === event.host_email, env, gid, sort, by, params.get("mine") === "1");
    if (!existing) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
    return page;
  }
  const name = String((await request.formData()).get("name") ?? "").trim();
  if (!name) return namePrompt(event, "", "Please enter your name.", 400);
  if (name.length > GUEST_NAME_MAX) {
    return namePrompt(event, name, `Your name must be ${GUEST_NAME_MAX} characters or fewer.`, 400);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `/e/${event.share_token}`,
      "set-cookie": `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`,
    },
  });
}

async function uploadPhoto(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);

  const form = await request.formData();
  const original = form.get("original");
  const thumb = form.get("thumb");
  if (!(original instanceof File) || !(thumb instanceof File)) return badRequest("Missing photo.");
  if (!IMAGE_TYPES.has(original.type) || thumb.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);

  const albumField = String(form.get("album") ?? "");
  let albumId: number | null = null;
  if (albumField) {
    const album = await env.DB.prepare("SELECT id FROM albums WHERE id = ? AND event_id = ?")
      .bind(Number(albumField), event.id)
      .first<{ id: number }>();
    if (!album) return badRequest("Unknown album.");
    albumId = album.id;
  }

  const approval = await env.DB.prepare("SELECT approval_required AS required FROM events WHERE id = ?").bind(event.id).first<{ required: number }>();
  const pending = approval?.required === 1 && (await sessionEmail(request, env)) !== event.host_email;
  const existingGuestId = guestId(request, token);
  const gid = existingGuestId ?? crypto.randomUUID();
  const id = crypto.randomUUID();
  const originalKey = `events/${event.id}/${id}/original`;
  const thumbKey = `events/${event.id}/${id}/thumb`;
  try {
    await env.PHOTOS.put(originalKey, original.stream(), { httpMetadata: { contentType: original.type } });
    await env.PHOTOS.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } });
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, event.id, name, original.type, Date.now(), albumId, gid, pending ? 0 : 1)
      .run();
  } catch (err) {
    await env.PHOTOS.delete([originalKey, thumbKey]);
    throw err;
  }
  const created = Response.json({ id, pending }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return created;
}

async function manageAlbums(request: Request, env: Env, token: string, id: string | undefined, action: string | undefined): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if ((await sessionEmail(request, env)) !== event.host_email) return badRequest("Only the host can manage albums.", 403);
  if (action === "delete") {
    const [, deleted] = await env.DB.batch([
      env.DB.prepare("UPDATE photos SET album_id = NULL WHERE album_id = ? AND event_id = ?").bind(Number(id), event.id),
      env.DB.prepare("DELETE FROM albums WHERE id = ? AND event_id = ?").bind(Number(id), event.id),
    ]);
    return deleted!.meta.changes === 0 ? notFound() : new Response(null, { status: 204 });
  }
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "name" in data ? data.name : null;
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return badRequest("Enter an album name.");
  if (name.length > ALBUM_NAME_MAX) return badRequest(`Album names must be ${ALBUM_NAME_MAX} characters or fewer.`);
  if (action === "rename") {
    const renamed = await env.DB.prepare("UPDATE albums SET name = ? WHERE id = ? AND event_id = ?").bind(name, Number(id), event.id).run();
    return renamed.meta.changes === 0 ? notFound() : Response.json({ id: Number(id), name });
  }
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(event.id, name, Date.now())
    .first<{ id: number }>();
  return Response.json({ id: row!.id, name }, { status: 201 });
}

async function canView(request: Request, env: Env, event: EventRow, id: string): Promise<boolean> {
  const photo = await env.DB.prepare("SELECT approved, guest_id FROM photos WHERE id = ? AND event_id = ?")
    .bind(id, event.id)
    .first<{ approved: number; guest_id: string | null }>();
  if (!photo) return false;
  if (photo.approved === 1) return true;
  const gid = guestId(request, event.share_token);
  if (gid && gid === photo.guest_id) return true;
  return (await sessionEmail(request, env)) === event.host_email;
}

async function likePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  if (!(await canView(request, env, event, id))) return notFound();
  const liked = request.method === "POST";
  const change = liked
    ? env.DB.prepare("INSERT OR IGNORE INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, ?)").bind(id, name, Date.now())
    : env.DB.prepare("DELETE FROM likes WHERE photo_id = ? AND guest_name = ?").bind(id, name);
  const [, count] = await env.DB.batch<{ n: number }>([
    change,
    env.DB.prepare("SELECT COUNT(*) AS n FROM likes WHERE photo_id = ?").bind(id),
  ]);
  return Response.json({ liked, count: count!.results[0]!.n });
}

async function starPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if ((await sessionEmail(request, env)) !== event.host_email) return badRequest("Only the host can highlight photos.", 403);
  const starred = request.method === "POST";
  const changed = await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ? AND event_id = ?")
    .bind(starred ? Date.now() : null, id, event.id)
    .run();
  if (changed.meta.changes === 0) return notFound();
  return Response.json({ starred });
}

async function photoInEvent(request: Request, env: Env, token: string, id: string): Promise<{ event: EventRow } | null> {
  const event = await findEvent(token, env);
  if (!event) return null;
  return (await canView(request, env, event, id)) ? { event } : null;
}

async function listComments(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT id, guest_name, body FROM comments WHERE photo_id = ? ORDER BY id").bind(id).all();
  return Response.json({ comments: rows.results });
}

async function addComment(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const found = await photoInEvent(request, env, token, id);
  if (!found) return notFound();
  const name = await actingName(request, env, found.event);
  if (!name) return badRequest("Enter your name first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "body" in data ? data.body : null;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return badRequest("Write a comment first.");
  if (body.length > COMMENT_MAX) return badRequest(`Comments must be ${COMMENT_MAX} characters or fewer.`);
  const row = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(id, name, body, Date.now())
    .first<{ id: number }>();
  return Response.json({ id: row!.id, guest_name: name, body }, { status: 201 });
}

async function deleteComment(request: Request, env: Env, token: string, id: string, commentId: string): Promise<Response> {
  const found = await photoInEvent(request, env, token, id);
  if (!found) return notFound();
  const email = await sessionEmail(request, env);
  if (email !== found.event.host_email) return badRequest("Only the host can delete comments.", 403);
  const deleted = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND photo_id = ?").bind(Number(commentId), id).run();
  if (deleted.meta.changes === 0) return notFound();
  return new Response(null, { status: 204 });
}

async function deletePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const email = await sessionEmail(request, env);
  if (email !== event.host_email) {
    const gid = guestId(request, token);
    const own = gid && (await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND guest_id = ?").bind(id, event.id, gid).first());
    if (!own) return badRequest("Only the host or the uploader can delete a photo.", 403);
  }
  return removePhoto(env, event, id);
}

function slug(text: string, fallback: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || fallback;
}

const SELECTION_MAX = 50;

async function downloadAll(env: Env, token: string, ids: string | null): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const filter = selected ? ` AND id IN (${selected.map(() => "?").join(",")})` : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, created_at FROM photos WHERE event_id = ? AND approved = 1${filter} ORDER BY created_at, rowid`,
  )
    .bind(event.id, ...(selected ?? []))
    .all<{ id: string; guest_name: string; content_type: string; created_at: number }>();
  const entries = photos.results.map((p) => ({
    name: `${slug(p.guest_name, "guest")}-${new Date(p.created_at).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${p.id.slice(0, 8)}.${EXTENSIONS[p.content_type] ?? "jpg"}`,
    time: p.created_at,
    open: async () => (await env.PHOTOS.get(`events/${event.id}/${p.id}/original`))?.body ?? null,
  }));
  return new Response(zipStream(entries), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slug(event.name, "event")}.zip"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif" };

function downloadName(eventName: string, id: string, contentType: string): string {
  const slug = eventName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "photo";
  return `${slug}-${id.slice(0, 8)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}

async function photoFile(request: Request, env: Env, token: string, id: string, kind: string, download: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!(await canView(request, env, event, id))) return notFound();
  const photo = await env.DB.prepare("SELECT content_type FROM photos WHERE id = ?")
    .bind(id)
    .first<{ content_type: string }>();
  if (!photo) return notFound();
  const object = await env.PHOTOS.get(`events/${event.id}/${id}/${kind}`);
  if (!object) return notFound();
  const disposition: Record<string, string> =
    download && kind === "original"
      ? { "content-disposition": `attachment; filename="${downloadName(event.name, id, photo.content_type)}"` }
      : {};
  return new Response(object.body, {
    headers: {
      ...disposition,
      "content-type": kind === "thumb" ? "image/jpeg" : photo.content_type,
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

async function setGuestFaces(request: Request, env: Env, token: string): Promise<Response> {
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

async function legacyFetch(request: Request, env: Env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    const iconRoute = request.method === "GET" ? ICON_PATHS[new URL(request.url).pathname] : undefined;
    if (iconRoute) return new Response(iconRoute.body(), { headers: { "content-type": iconRoute.type, "cache-control": "public, max-age=86400" } });
    if (route === `GET ${HOST_MANIFEST_PATH}`) return manifestResponse(APP_NAME, "/host", "/");
    const eventManifestMatch = EVENT_MANIFEST_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (eventManifestMatch && request.method === "GET") return eventManifest(env, eventManifestMatch[1]!);
    const hostResponse = await hostRoute(request, env);
    if (hostResponse) return hostResponse;
    const extendMatch =EXTEND_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (extendMatch && request.method === "POST") return extendEvent(request, env, extendMatch[1]!);
    const url = new URL(request.url);
    const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(url.pathname);
    if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);
    const blocked = await accessRoute(request, env, url.pathname);
    if (blocked) return blocked;
    const deleteMatch = PHOTO_DELETE_PATH_PATTERN.exec(url.pathname);
    if (deleteMatch) {
      return request.method === "POST" ? deletePhoto(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
    }
    const guestFacesMatch = GUEST_FACES_PATH_PATTERN.exec(url.pathname);
    if (guestFacesMatch) return setGuestFaces(request, env, guestFacesMatch[1]!);
    const digestMatch = DIGEST_PATH_PATTERN.exec(url.pathname);
    if (digestMatch) {
      const token = digestMatch[1]!;
      return subscribeDigest(request, env, await findEvent(token, env), guestId(request, token));
    }
    const albumsMatch = ALBUMS_PATH_PATTERN.exec(url.pathname);
    if (albumsMatch) return manageAlbums(request, env, albumsMatch[1]!, albumsMatch[2], albumsMatch[3]);
    const commentsMatch = COMMENTS_PATH_PATTERN.exec(url.pathname);
    if (commentsMatch) {
      const [, t, id] = commentsMatch;
      if (request.method === "GET") return listComments(request, env, t!, id!);
      return request.method === "POST" ? addComment(request, env, t!, id!) : notFound();
    }
    const commentDeleteMatch = COMMENT_DELETE_PATH_PATTERN.exec(url.pathname);
    if (commentDeleteMatch) {
      const [, t, id, cid] = commentDeleteMatch;
      return request.method === "POST" ? deleteComment(request, env, t!, id!, cid!) : notFound();
    }
    const starMatch = STAR_PATH_PATTERN.exec(url.pathname);
    if (starMatch) {
      const allowed = request.method === "POST" || request.method === "DELETE";
      return allowed ? starPhoto(request, env, starMatch[1]!, starMatch[2]!) : notFound();
    }
    const likeMatch = LIKE_PATH_PATTERN.exec(url.pathname);
    if (likeMatch) {
      const allowed = request.method === "POST" || request.method === "DELETE";
      return allowed ? likePhoto(request, env, likeMatch[1]!, likeMatch[2]!) : notFound();
    }
    const slideshowMatch = SLIDESHOW_PATH_PATTERN.exec(url.pathname);
    if (slideshowMatch) return slideshowRoute(request, env, slideshowMatch);
    const zipMatch = ZIP_PATH_PATTERN.exec(url.pathname);
    if (zipMatch) return request.method === "GET" ? downloadAll(env, zipMatch[1]!, url.searchParams.get("ids")) : notFound();
    const fileMatch = PHOTO_FILE_PATH_PATTERN.exec(url.pathname);
    if (fileMatch) {
      const download = url.searchParams.has("download");
      return request.method === "GET" ? photoFile(request, env, fileMatch[1]!, fileMatch[2]!, fileMatch[3]!, download) : notFound();
    }
    const match = EVENT_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (match) {
      if (match[2] === "/photos") {
        return request.method === "POST" ? uploadPhoto(request, env, match[1]!) : notFound();
      }
      const isNameSubmit = match[2] !== undefined;
      if (request.method === (isNameSubmit ? "POST" : "GET")) {
        return guestEvent(request, env, match[1]!, isNameSubmit);
      }
    }
    return html(landingPage((await sessionEmail(request, env)) !== null));
}

const app = new Hono<{ Bindings: Env }>();

app.get("/health", () => Response.json({ status: "ok" }));
app.get("/login", () => loginPage());
app.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
app.get("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
app.get("/host", (c) => hostHome(c.req.raw, c.env));
app.get("/host/new", (c) => newEventForm(c.req.raw, c.env));
app.post("/host", (c) => createEvent(c.req.raw, c.env));
app.post("/logout", (c) => logout(c.req.raw, c.env));
app.all("*", (c) => legacyFetch(c.req.raw, c.env));

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExpiry(env).then(() => runDigests(env)));
  },
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
