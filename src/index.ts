import { Hono } from "hono";
import qrcode from "qrcode-generator";
import { ICON_180_BASE64, ICON_512_BASE64 } from "./icons";
import { zipStream } from "./zip";
import { landingPage } from "./pages/landing";
import { SLIDESHOW_SCRIPT, SLIDESHOW_STYLES } from "./pages/slideshow";
import { STYLES } from "./pages/styles";
import { NOT_FOUND_PAGE } from "./pages/not-found";

const APP_NAME = "Photos";
const BACK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`;

const HOST_SHEETS_SCRIPT = `
const SWIPE_CLOSE = 60;
let opener = null;
function openSheet(sheet) { opener = document.activeElement; sheet.showModal(); }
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
  sheet.addEventListener("close", () => opener?.focus());
}
for (const cancel of document.querySelectorAll("dialog.sheet .cancel")) cancel.addEventListener("click", () => cancel.closest("dialog").close());
`;

function appBar(title: string, right = ""): string {
  const back = right ? "" : `<a class="back" href="/host" aria-label="Your events">${BACK_ICON}</a>`;
  return `<header class="appbar">${back}<h1>${escapeHtml(title)}</h1>${right}</header>`;
}

const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_S = 30 * 24 * 60 * 60;
const SESSION_COOKIE = "session";
const FROM_ADDRESS = "photos@ynarwal.com";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

const SHARE_ORIGIN = "https://photos.ynarwal.com";
const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function newShareToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}

function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
}

type EventRow = { id: number; host_email: string; name: string; event_date: string; share_token: string; expires_at: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const EVENT_LIFETIME_MS = 90 * DAY_MS;
const WARNINGS = [
  { days: 60, column: "warned_60_at" },
  { days: 80, column: "warned_80_at" },
] as const;
const EVENT_LIVE = `COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) > ?`;

// Rows created by code from before the expiry migration have no expires_at.
const EVENT_COLUMNS = `id, host_email, name, event_date, share_token, COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) AS expires_at`;
const EXTEND_PATH_PATTERN = /^\/host\/events\/(\d+)\/extend$/;

const EXPIRY_WARNING_DAYS = 14;
const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_YEAR_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "Wed 9 Dec", or "Sat 14 Feb 2027" when the year is not the current one.
export function formatEventDate(isoDate: string, now = Date.now()): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const format = date.getUTCFullYear() === new Date(now).getUTCFullYear() ? DAY_FORMAT : DAY_YEAR_FORMAT;
  return format.format(date).replace(",", "");
}

// HTML: "Expires in 90 days", wrapped in a warning span under 14 days.
export function formatExpiry(expiresAt: number, now = Date.now()): string {
  const days = Math.max(0, Math.floor(expiresAt / DAY_MS) - Math.floor(now / DAY_MS));
  const text = days === 0 ? "Expires today" : days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
  return days < EXPIRY_WARNING_DAYS ? `<span class="warn">${text}</span>` : text;
}

function expiryDate(event: EventRow): string {
  return new Date(event.expires_at).toISOString().slice(0, 10);
}

export function expirySheet(event: EventRow, now = Date.now()): string {
  if (event.expires_at - now > EXPIRY_WARNING_DAYS * DAY_MS) return "";
  return `<dialog id="expiry-sheet" class="sheet" aria-labelledby="expiry-title">
<div class="sheet-header"><h2 id="expiry-title">Photos will be deleted</h2><button type="button" id="expiry-close" class="text">Close</button></div>
<p class="hint">These photos will be deleted on ${formatEventDate(expiryDate(event), now)}. Download them before then.</p>
<a id="expiry-download" class="button" href="/e/${event.share_token}/photos.zip" download>Download all</a>
</dialog>`;
}

const GUEST_COOKIE = "guest_name";
const GUEST_NAME_MAX = 100;
const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
const DIGEST_PATH_PATTERN = /^\/e\/([^/]+)\/digest$/;
const UNSUBSCRIBE_PATH_PATTERN = /^\/unsubscribe\/([0-9a-f]{32})$/;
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
const SLIDESHOW_PATH_PATTERN = /^\/e\/([^/]+)\/slideshow(\/photos)?$/;
const ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/photos\.zip$/;
const PHOTO_MAX_BYTES = 25 * 1024 * 1024;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);

function notFound(): Response {
  return new Response(NOT_FOUND_PAGE, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

function guestName(request: Request): string | null {
  const raw = getCookie(request, GUEST_COOKIE);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

const HOST_NAME = "Host";
const GUEST_ID_PATTERN = /^[0-9a-f-]{36}$/;

function guestIdCookie(token: string): string {
  return `guest_id_${token}`;
}

function guestId(request: Request, token: string): string | null {
  const raw = getCookie(request, guestIdCookie(token));
  return raw && GUEST_ID_PATTERN.test(raw) ? raw : null;
}

function guestIdSetCookie(token: string, id: string): string {
  return `${guestIdCookie(token)}=${id}; Path=/e/${token}; Max-Age=${GUEST_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

async function actingName(request: Request, env: Env, event: EventRow): Promise<string | null> {
  const name = guestName(request);
  if (name) return name;
  return (await sessionEmail(request, env)) === event.host_email ? HOST_NAME : null;
}

const PASSWORD_MIN = 4;
const PASSWORD_MAX = 200;
const PASSWORD_COOKIE = "event_access";
const PASSWORD_COOKIE_TTL_S = 30 * 24 * 60 * 60;
const PASSWORD_ITERATIONS = 100000;
const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_PATH_PATTERN = /^\/e\/([^/]+)\/password$/;
const EVENT_ANY_PATH_PATTERN = /^\/e\/([^/]+)(\/.*)?$/;
const WELCOME_PATH_PATTERN = /^\/host\/events\/(\d+)\/welcome$/;
const WELCOME_NOTE_MAX = 280;
const COVER_PHOTOS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cover-photos$/;
const COVER_PAGE_SIZE = 30;
const APPROVAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/approval$/;
const REVIEW_PATH_PATTERN = /^\/host\/events\/(\d+)\/review\/(all|[0-9a-f-]{36})\/(approve|delete)$/;
const HOST_PASSWORD_PATH_PATTERN = /^\/host\/events\/(\d+)\/password$/;

type LockedEvent = EventRow & { password_hash: string; password_salt: string; password_version: number };

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PASSWORD_ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

async function accessValue(event: LockedEvent): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${event.password_hash}:${event.password_version}`));
  return toHex(new Uint8Array(digest));
}

async function findLockedEvent(token: string, env: Env): Promise<LockedEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  return env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, password_hash, password_salt, password_version FROM events WHERE share_token = ? AND password_hash IS NOT NULL AND ${EVENT_LIVE}`,
  )
    .bind(token, Date.now())
    .first<LockedEvent>();
}

function passwordPrompt(event: LockedEvent, error = "", status = 200): Response {
  const form = `<form method="post" action="/e/${event.share_token}/password">
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<label>Password <input type="password" name="password" maxlength="${PASSWORD_MAX}" required autocomplete="current-password" autofocus></label>
<button type="submit">Continue</button>
</form>`;
  return authPage(event.name, escapeHtml(event.name), "This event is password protected", form, status, installHead(`/e/${event.share_token}/manifest.webmanifest`));
}

async function submitPassword(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findLockedEvent(token, env);
  if (!event) {
    const open = await findEvent(token, env);
    return open ? new Response(null, { status: 303, headers: { location: `/e/${token}` } }) : notFound();
  }
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM password_attempts WHERE event_id = ? AND ip = ? AND attempted_at > ?")
    .bind(event.id, ip, Date.now() - ATTEMPT_WINDOW_MS)
    .first<{ n: number }>();
  if (recent!.n >= ATTEMPT_LIMIT) return passwordPrompt(event, "Too many wrong passwords. Try again in a few minutes.", 429);
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "").slice(0, PASSWORD_MAX);
  if ((await hashPassword(password, event.password_salt)) !== event.password_hash) {
    await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, ?, ?)").bind(event.id, ip, Date.now()).run();
    return passwordPrompt(event, "That password is wrong. Try again.", 401);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `/e/${event.share_token}`,
      "set-cookie": `${PASSWORD_COOKIE}=${await accessValue(event)}; Path=/e/${event.share_token}; Max-Age=${PASSWORD_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

async function passwordGate(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const match = EVENT_ANY_PATH_PATTERN.exec(pathname);
  if (!match || match[2] === "/manifest.webmanifest") return null;
  const event = await findLockedEvent(match[1]!, env);
  if (!event) return null;
  if (getCookie(request, PASSWORD_COOKIE) === (await accessValue(event))) return null;
  if ((await sessionEmail(request, env)) === event.host_email) return null;
  if (match[2] === undefined && request.method === "GET") return passwordPrompt(event, "", 401);
  return badRequest("Password required.", 401);
}

async function findEvent(token: string, env: Env): Promise<EventRow | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE share_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<EventRow>();
}

const THEME_DARK = "#111214";
const THEME_LIGHT = "#f4f5f7";
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
const HOST_MANIFEST_PATH = "/manifest.webmanifest";
const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
const ICON_PATHS: Record<string, { type: string; body: () => BodyInit }> = {
  "/icon.svg": { type: "image/svg+xml", body: () => ICON_SVG },
  "/icon-180.png": { type: "image/png", body: () => base64Bytes(ICON_180_BASE64) },
  "/icon-512.png": { type: "image/png", body: () => base64Bytes(ICON_512_BASE64) },
};

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

function installHead(manifestHref: string): string {
  return `<meta name="theme-color" content="${THEME_LIGHT}" media="(prefers-color-scheme: light)"><meta name="theme-color" content="${THEME_DARK}" media="(prefers-color-scheme: dark)"><link rel="manifest" href="${manifestHref}"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png">`;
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

function authPage(title: string, heading: string, lead: string, content: string, status = 200, extraHead = ""): Response {
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title>${extraHead}${STYLES}</head>
<body class="auth">
<p class="wordmark">${APP_NAME}</p>
<h1>${heading}</h1>
<p>${lead}</p>
${content}
</body>
</html>`, status);
}

function hostAuthPage(title: string, lead: string, content: string): Response {
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title>${STYLES}</head>
<body class="host auth">
<header class="appbar"><h1>${escapeHtml(title)}</h1></header>
<main>
<p>${lead}</p>
${content}
</main>
</body>
</html>`);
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

function photoCount(n: number): string {
  return `${n} ${n === 1 ? "photo" : "photos"}`;
}

function counterDigits(n: number): string {
  return String(n).padStart(3, "0");
}

function daysLeft(expiresAt: number, now = Date.now()): { text: string; soon: boolean } {
  const days = Math.max(0, Math.ceil((expiresAt - now) / DAY_MS));
  return { text: `${days} ${days === 1 ? "day" : "days"} left`, soon: expiresAt - now <= EXPIRY_WARNING_DAYS * DAY_MS };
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
<div id="viewer-bar">
<div class="info">
<span id="who"></span>
<div class="actions">
<button type="button" id="comments-btn" class="pill" aria-label="Comments"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg><span class="n" id="comments-btn-count">0</span></button>
<button type="button" id="like-full" class="pill like" aria-pressed="false" aria-label="Like">${HEART}<span class="n">0</span></button>
${isHost ? `<button type="button" id="star-full" class="pill star" aria-pressed="false" aria-label="Highlight">${STAR}</button>` : ""}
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
function addPhoto(id, pending, tile) {
  const figure = document.createElement("figure");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "open";
  button.dataset.id = id;
  const img = document.createElement("img");
  img.src = "/e/${event.share_token}/photos/" + id + "/thumb";
  img.alt = "Photo by " + GUEST;
  button.append(img);
  button.insertAdjacentHTML("beforeend", ${JSON.stringify(CHECK_BADGE)});
  if (document.body.classList.contains("selecting")) button.setAttribute("aria-pressed", "false");
  button.dataset.name = GUEST;
  figure.dataset.album = uploadAlbum;
  figure.dataset.mine = "1";
  figure.hidden = activeAlbum === "starred" || (activeAlbum !== "" && figure.dataset.album !== activeAlbum) || (BY !== "" && BY !== GUEST);
  figure.append(button);
  if (pending) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(PENDING_LABEL)});
  figure.insertAdjacentHTML("beforeend", ${JSON.stringify(likeButton(false, 0))});
  if (IS_HOST) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(starButton(false))});
  if (tile) tile.replaceWith(figure);
  else if (SORT === "oldest") grid.append(figure); else grid.prepend(figure);
  figure.classList.add("arrived");
  updateCount();
}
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
  if (dst) dst.setAttribute("aria-pressed", String(current.closest("figure").dataset.starred === "1"));
}
async function toggleStar(figure) {
  const button = figure.querySelector("button.star");
  const id = figure.querySelector("button.open").dataset.id;
  const starred = figure.dataset.starred !== "1";
  const res = await fetch("/e/${event.share_token}/photos/" + id + "/star", { method: starred ? "POST" : "DELETE" });
  if (!res.ok) return;
  if (starred) figure.dataset.starred = "1"; else delete figure.dataset.starred;
  button.setAttribute("aria-pressed", String(starred));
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
function run(file, tile) {
  queue = queue.then(async () => {
    const ok = await upload(file, tile);
    finished++;
    if (!ok) failed++;
    showStatus();
    if (finished === total && failed && !uploadSheet.open) uploadSheet.showModal();
  });
}
const SVG_NS = "http://www.w3.org/2000/svg";
function uploadTile(file) {
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.album = uploadAlbum;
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
  for (const file of files) run(file, uploadTile(file));
  e.target.value = "";
});
async function thumbnail(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("thumbnail failed"))), "image/jpeg", 0.8));
}
async function upload(file, tile) {
  try {
    if (!file.type.startsWith("image/")) throw new Error("not an image");
    if (file.size > ${PHOTO_MAX_BYTES}) throw new Error("over 25 MB");
    const body = new FormData();
    body.append("original", file);
    body.append("album", uploadAlbum);
    body.append("thumb", await thumbnail(file), "thumb.jpg");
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
    addPhoto(saved.id, saved.pending, tile);
    if (!digestDone) document.getElementById("digest").hidden = false;
    return true;
  } catch (err) {
    tile.remove();
    updateCount();
    const item = document.createElement("li");
    const message = document.createElement("p");
    message.textContent = file.name + " didn't upload (" + err.message + ")";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry";
    retry.addEventListener("click", () => {
      item.remove();
      if (!failedList.children.length) uploadSheet.close();
      failed--;
      finished--;
      showStatus();
      run(file, uploadTile(file));
    });
    item.append(message, retry);
    failedList.append(item);
    return false;
  }
}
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

function badRequest(message: string, status = 400): Response {
  return new Response(message, { status, headers: { "content-type": "text/plain" } });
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

async function removePhoto(env: Env, event: EventRow, id: string): Promise<Response> {
  const [, , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(event.id, id),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(id, event.id),
  ]);
  if (deleted!.meta.changes === 0) return notFound();
  await env.PHOTOS.delete([`events/${event.id}/${id}/original`, `events/${event.id}/${id}/thumb`]);
  return new Response(null, { status: 204 });
}

async function slideshowPhotos(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 ORDER BY created_at, rowid").bind(event.id).all<{ id: string }>();
  return Response.json({ ids: rows.results.map((r) => r.id) }, { headers: { "cache-control": "no-store" } });
}

async function slideshowPage(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const base = `/e/${event.share_token}`;
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(event.name)}</title>
<style>${SLIDESHOW_STYLES}</style></head>
<body>
<div id="stage"><img alt=""><img alt=""></div>
<p id="empty">Waiting for photos…</p>
<div id="join">
<div class="qr">${qrSvg(`${SHARE_ORIGIN}/e/${event.share_token}`)}</div>
<div><p class="name">${escapeHtml(event.name)}</p><p class="hint">Scan to add your photos</p></div>
</div>
<div id="controls" hidden>
<button type="button" id="pause">Pause</button>
<button type="button" id="next">Next</button>
<a id="exit" href="${base}">Exit</a>
</div>
<script>const BASE = "${base}";${SLIDESHOW_SCRIPT}</script>
</body>
</html>`);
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

type EventCard = EventRow & { photo_count: number; cover_id: string | null };

function eventRow(event: EventCard): string {
  const cover = event.cover_id
    ? `<img class="cover" src="/e/${event.share_token}/photos/${event.cover_id}/thumb" alt="" loading="lazy">`
    : `<span class="cover" aria-hidden="true">${escapeHtml(Array.from(event.name)[0]?.toUpperCase() ?? "")}</span>`;
  const photos = `${event.photo_count} ${event.photo_count === 1 ? "photo" : "photos"}`;
  const left = event.expires_at <= Date.now() ? `<small class="stamp">Expired</small>` : `<small class="left">${daysLeft(event.expires_at).text}</small>`;
  return `<a class="row" href="/host/events/${event.id}">${cover}<span class="text"><strong>${escapeHtml(event.name)}</strong><small>${formatEventDate(event.event_date)} · ${photos}</small>${left}</span><svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`;
}

const CARDS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cards$/;
const CARD_LAYOUTS = { a6: "A6 card", tent: "Tent card", a4: "A4 sign" } as const;
type CardLayout = keyof typeof CARD_LAYOUTS;
const CARD_PAGE_SIZE: Record<CardLayout, string> = { a6: "A6", tent: "A4 landscape", a4: "A4" };
const CARD_ASPECT: Record<CardLayout, string> = { a6: "105 / 148", tent: "297 / 210", a4: "210 / 297" };
const SHORT_LINK_TOKEN_CHARS = 6;

function isCardLayout(value: string | null): value is CardLayout {
  return value !== null && Object.hasOwn(CARD_LAYOUTS, value);
}

async function cardsPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<EventRow>();
  if (!event) return notFound();
  const asked = new URL(request.url).searchParams.get("layout");
  const layout: CardLayout = isCardLayout(asked) ? asked : "a6";
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const shortLink = `${link.replace(/^https?:\/\//, "").slice(0, -event.share_token.length + SHORT_LINK_TOKEN_CHARS)}…`;
  const face = (flip = false) => `<div class="face${flip ? " flip" : ""}">
<h2>${escapeHtml(event.name)}</h2>
<p class="when">${formatEventDate(event.event_date)}</p>
<div class="qr">${qrSvg(link)}</div>
<p class="how">Scan to add your photos, no app needed</p>
<p class="url">${escapeHtml(shortLink)}</p>
</div>`;
  const faces = layout === "tent" ? face(true) + face() : face();
  const tabs = (Object.keys(CARD_LAYOUTS) as CardLayout[])
    .map((key) => `<a href="/host/events/${event.id}/cards?layout=${key}"${key === layout ? ' aria-current="page"' : ""}>${CARD_LAYOUTS[key]}</a>`)
    .join("");
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Print cards · ${escapeHtml(event.name)}</title>
${STYLES}
<style>
.tabs { display: flex; gap: 8px; overflow-x: auto; margin: 0 0 var(--space-md); }
.tabs a { flex: none; min-height: 40px; padding: 0 16px; border-radius: var(--radius-pill); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; }
body.host .tabs a[aria-current] { background: var(--wrapper-cobalt); color: var(--print-white); }
button.print { width: auto; min-height: 48px; padding: 0 24px; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.sheet { container-type: inline-size; display: flex; flex-direction: column; width: 100%; max-width: 24rem; aspect-ratio: ${CARD_ASPECT[layout]}; margin: var(--space-md) auto; background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35); overflow: hidden; }
body.host > .sheet { width: calc(100% - 2 * var(--pad)); margin: var(--space-md) auto; }
.sheet.tent { max-width: 40rem; }
.sheet.a4 { max-width: 30rem; }
.face { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 6cqw; }
.face.flip { transform: rotate(180deg); }
.sheet.tent .face + .face { border-top: 1px dashed #000; }
.face h2 { font-size: 9cqw; line-height: 1.1; margin: 0; }
.face p { margin: 1cqw 0; }
.face .when { font-size: 4cqw; }
.face .qr { width: 55cqw; margin: 4cqw auto; line-height: 0; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-size: 4.5cqw; font-weight: 700; }
.face .url { font-size: 3.5cqw; white-space: nowrap; }
.sheet.tent .face h2 { font-size: 5cqw; }
.sheet.tent .face .when, .sheet.tent .face .how { font-size: 2.4cqw; }
.sheet.tent .face .url { font-size: 2cqw; }
.sheet.tent .face .qr { width: 24cqw; margin: 1.5cqw auto; }
.sheet.tent .face { padding: 2cqw; }
@page { size: ${CARD_PAGE_SIZE[layout]}; margin: 0; }
@media print {
  body.host { padding: 0; background: #fff; }
  .noprint, .appbar { display: none !important; }
  body.host > .sheet { width: 100%; max-width: none; height: 100vh; aspect-ratio: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; }
}
</style></head>
<body class="host">
${appBar("Print cards")}
<nav class="tabs noprint" aria-label="Layout">${tabs}</nav>
<p class="note noprint">Use your browser's Print, or Save as PDF.</p>
<button type="button" class="print noprint">Print</button>
<section class="sheet ${layout}">${faces}</section>
<script>document.querySelector(".print").addEventListener("click", () => print());</script>
</body></html>`);
}

export type EventStats = {
  guests: number;
  photos: number;
  likes: number;
  comments: number;
  top: { name: string; photos: number }[];
  hours: number[];
};

export async function eventStats(env: Env, eventId: number): Promise<EventStats> {
  const totals = await env.DB.prepare(
    `SELECT COUNT(DISTINCT guest_name) AS guests, COUNT(*) AS photos,
      (SELECT COUNT(*) FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1)) AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1)) AS comments
    FROM photos WHERE event_id = ?1 AND approved = 1`,
  )
    .bind(eventId)
    .first<{ guests: number; photos: number; likes: number; comments: number }>();
  const top = (
    await env.DB.prepare("SELECT guest_name AS name, COUNT(*) AS photos FROM photos WHERE event_id = ? AND approved = 1 GROUP BY guest_name ORDER BY photos DESC, name LIMIT 5")
      .bind(eventId)
      .all<{ name: string; photos: number }>()
  ).results;
  const perHour = (
    await env.DB.prepare("SELECT (created_at / 3600000) % 24 AS hour, COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 GROUP BY hour")
      .bind(eventId)
      .all<{ hour: number; n: number }>()
  ).results;
  const hours = new Array<number>(24).fill(0);
  for (const row of perHour) hours[row.hour] = row.n;
  return { ...totals!, top, hours };
}

function statsCard(stats: EventStats): string {
  const max = Math.max(1, ...stats.hours);
  const bars = stats.hours
    .map((n, hour) => {
      const h = Math.round((n / max) * 40);
      const label = `${String(hour).padStart(2, "0")}:00 UTC: ${photoCount(n)}`;
      return `<rect x="${hour * 10 + 1}" y="${40 - h}" width="8" height="${h}" fill="currentColor"/><rect class="bar" tabindex="0" x="${hour * 10}" y="0" width="10" height="40" fill="transparent" data-label="${label}"><title>${label}</title></rect>`;
    })
    .join("");
  const top = stats.top.length
    ? `<ol class="top">${stats.top.map((t) => `<li>${escapeHtml(t.name)} · ${photoCount(t.photos)}</li>`).join("")}</ol>`
    : "";
  return `<div class="card stats" id="stats">
<h2>Stats</h2>
<p><span id="stat-guests">${stats.guests}</span> guests · <span id="stat-photos">${stats.photos}</span> photos · <span id="stat-likes">${stats.likes}</span> likes · <span id="stat-comments">${stats.comments}</span> comments</p>
${top}
<p class="note">Uploads by hour of day (UTC)</p>
<svg class="hours" viewBox="0 0 240 40" width="100%" height="64" preserveAspectRatio="none" aria-label="Uploads by hour of day" style="color:var(--accent)">${bars}</svg>
<div class="hour-axis" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
<p class="note" id="hour-readout" aria-live="polite">Hover or focus a bar to see its count.</p>
</div>
`;
}

const HOST_EVENT_PATH_PATTERN =/^\/host\/events\/(\d+)$/;

async function hostEventPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, extended, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, approval_required FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<EventRow & { extended: number; faces_enabled: number; protected: number; cover_photo_id: string | null; welcome_note: string | null; approval_required: number }>();
  if (!event) return notFound();
  const hasPhotos = (await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE event_id = ? AND approved = 1 LIMIT 1").bind(event.id).first()) !== null;
  const pending = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id).all<{ id: string; guest_name: string }>()).results;
  const review = pending.length
    ? `<div class="card review">
<h2>To review (${pending.length})</h2>
<form method="post" action="/host/events/${event.id}/review/all/approve"><button type="submit" class="secondary">Approve all</button></form>
${pending
  .map(
    (p) => `<div class="pending-photo"><img src="/e/${event.share_token}/photos/${p.id}/thumb" alt="Photo by ${escapeHtml(p.guest_name)}"><span>${escapeHtml(p.guest_name)}</span><form method="post" action="/host/events/${event.id}/review/${p.id}/approve"><button type="submit" class="secondary">Approve</button></form><form method="post" action="/host/events/${event.id}/review/${p.id}/delete"><button type="submit" class="danger">Delete</button></form></div>`,
  )
  .join("\n")}
</div>`
    : "";
  const coverPreview = event.cover_photo_id
    ? `<img class="cover-preview" src="/e/${event.share_token}/photos/${event.cover_photo_id}/thumb" alt="">`
    : `<span class="cover-preview" aria-hidden="true"></span>`;
  const coverPicker = hasPhotos
    ? `<input type="hidden" name="cover" value="${event.cover_photo_id ?? ""}">
<div class="cover-row">${coverPreview}<span>${event.cover_photo_id ? "Cover photo" : "No cover"}</span><button type="button" class="secondary" id="cover-change">Change</button></div>`
    : '<p class="note">Upload photos to pick a cover.</p>';
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const extendedUntil = formatEventDate(new Date(event.expires_at + EVENT_LIFETIME_MS).toISOString().slice(0, 10));
  const extend = event.extended
    ? ""
    : `<form method="post" action="/host/events/${event.id}/extend" class="extend"><button type="submit" class="secondary">Extend by 90 days</button></form>
<p class="note">Moves the expiry to ${extendedUntil}. You can only do this once.</p>`;
  const stats = await eventStats(env, event.id);
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(event.name)}</title>${installHead(HOST_MANIFEST_PATH)}
${STYLES}
<style>
.qr { display: flex; justify-content: center; margin: 8px 0; }
.qr .tile { background: #fff; border-radius: 16px; padding: 16px; width: 100%; max-width: 232px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: auto; }
.linkrow { display: flex; align-items: center; gap: 4px; }
.linkrow .link { flex: 1; min-width: 0; color: var(--muted); overflow: hidden; white-space: nowrap; }
.hour-axis { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }
.hours .bar:hover, .hours .bar:focus { fill: var(--line); outline: none; }
.linkrow button.icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); }
.linkrow button[hidden] { display: none; }
.linkrow svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
button.print { width: 100%; margin: 8px 0 0; }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form > button, section.event button.print { width: auto; padding-left: 20px; padding-right: 20px; }
}
#toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--fg); color: var(--bg); padding: 8px 16px; border-radius: 999px; font-size: 14px; opacity: 0; pointer-events: none; transition: opacity 0.15s; }
#toast.show { opacity: 1; }
div.card h2 { font-size: 17px; margin: 8px 0; }
div.card form, div.card p { margin: 0; }
.note { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
.cover-row { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
.cover-row > span:not(.cover-preview) { flex: 1; }
.cover-row button { width: auto; margin: 0; }
.cover-preview { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); }
#cover-sheet .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; max-height: 55vh; overflow-y: auto; margin-top: var(--space-sm); }
dialog.sheet button.tile { margin: 0; padding: 0; min-height: 0; aspect-ratio: 1; border: 0; border-radius: 0; background: var(--line); overflow: hidden; }
dialog.sheet button.tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
dialog.sheet button.tile[aria-current="true"] { outline: 3px solid var(--accent); outline-offset: -3px; }
textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
textarea:focus { outline: none; border-color: var(--accent); }
.welcome-form .note { margin-top: 0; }
a.pill { justify-content: center; width: 100%; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; text-decoration: none; }
a.outline { justify-content: center; width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 999px; font-weight: 700; text-decoration: none; margin-top: 8px; }
@media print {
  body > *:not(.event) { display: none; }
  .event > *:not(.sharecard), .sharecard > *:not(.qr) { display: none; }
  .sharecard { border: 0; padding: 0; margin: 0; }
  .qr svg { width: 15cm; max-width: none; height: 15cm; }
}
</style></head>
<body class="host">
${appBar(event.name)}
<section class="event">
<div class="card sharecard">
<h2>Share with guests</h2>
<div class="qr"><div class="tile">${qrSvg(link)}</div></div>
<div class="linkrow">
<span class="link" data-link="${link}" title="${link}">${shortLink(link)}</span>
<button type="button" class="copy icon" data-link="${link}" aria-label="Copy link">${COPY_ICON}</button>
<button type="button" class="share icon" data-link="${link}" data-name="${escapeHtml(event.name)}" aria-label="Share" hidden>${SHARE_ICON}</button>
</div>
${event.protected ? '<p class="note">Guests will also need the password</p>' : ""}
<button type="button" class="secondary print">Print QR code</button>
<a class="outline" id="cards" href="/host/events/${event.id}/cards">Print cards</a>
<a class="pill" href="/e/${event.share_token}">Open event</a>
<a class="outline" id="slideshow" href="/e/${event.share_token}/slideshow">Start slideshow</a>
<div id="toast" role="status"></div>
</div>
<p class="when">${formatEventDate(event.event_date)} · ${stats.guests === 1 ? "1 guest" : `${stats.guests} guests`} · ${photoCount(stats.photos)} · ${formatExpiry(event.expires_at)}</p>
${review}
<div class="card">
<h2>Guest page</h2>
<form method="post" action="/host/events/${event.id}/welcome" class="welcome-form">
<label>Welcome note <textarea name="note" maxlength="${WELCOME_NOTE_MAX}" rows="3">${escapeHtml(event.welcome_note ?? "")}</textarea></label>
<p class="note">Up to ${WELCOME_NOTE_MAX} characters.</p>
${coverPicker}
<button type="submit" class="secondary">Save</button>
</form>
</div>
<div class="card">
<h2>Settings</h2>
<form method="post" action="/host/events/${event.id}/faces" class="faces">
<label class="switch-row"><span>Let guests find photos they're in</span><input type="checkbox" role="switch" name="faces" value="1"${event.faces_enabled ? " checked" : ""}></label>
<p class="note">Guests can choose to find photos of themselves. Nobody is matched unless they turn it on.</p>
<noscript><button type="submit" class="secondary">Save</button></noscript>
</form>
<form method="post" action="/host/events/${event.id}/approval" class="approval">
<label class="switch-row"><span>Approve photos before guests see them</span><input type="checkbox" role="switch" name="approval" value="1"${event.approval_required ? " checked" : ""}></label>
<p class="note">New photos stay hidden from other guests until you approve them. Whoever uploaded a photo can still see it.</p>
<noscript><button type="submit" class="secondary">Save</button></noscript>
</form>
<form method="post" action="/host/events/${event.id}/password" class="protect">
<label class="switch-row"><span>Password protect this event</span><input type="checkbox" role="switch" name="protect" value="1"${event.protected ? " checked" : ""}></label>
<div class="pw"${event.protected ? "" : " hidden"}>
<label>${event.protected ? "New password" : "Password"} <input type="password" name="password" minlength="${PASSWORD_MIN}" maxlength="${PASSWORD_MAX}" autocomplete="new-password"${event.protected ? "" : " disabled"}></label>
<button type="submit" class="secondary">${event.protected ? "Change password" : "Save password"}</button>
</div>
<p class="note">Guests need the link and the password. If you forget it, set a new one.</p>
</form>
${extend}
</div>
${statsCard(stats)}
<div class="card danger-zone">
<h2>Danger zone</h2>
<form method="post" action="/host/events/${event.id}/revoke" class="revoke"><button type="submit" class="danger">Revoke link</button></form>
<p class="note">Old link and QR code stop working. Photos stay.</p>
</div>
</section>
<dialog id="cover-sheet" class="sheet" aria-labelledby="cover-title">
<div class="sheet-header"><h2 id="cover-title">Cover photo</h2><button type="button" class="secondary text cancel">Close</button></div>
<button type="button" class="secondary" id="cover-none">No cover</button>
<div class="cover-grid" id="cover-grid"></div>
</dialog>
<dialog id="revoke-sheet" class="sheet" aria-labelledby="revoke-title">
<h2 id="revoke-title">Revoke this link?</h2>
<p class="hint">The old link and QR code will stop working for everyone who has them. Photos stay.</p>
<button type="button" id="revoke-confirm" class="danger">Yes, revoke it</button>
<button type="button" class="secondary cancel">Cancel</button>
</dialog>
<script>
${HOST_SHEETS_SCRIPT}
const coverChange = document.getElementById("cover-change");
if (coverChange) {
  const coverSheet = document.getElementById("cover-sheet");
  const coverGrid = document.getElementById("cover-grid");
  const welcomeForm = document.querySelector(".welcome-form");
  const photoBase = "/e/${event.share_token}/photos/";
  let loaded = 0;
  let more = true;
  let loading = false;
  async function loadCovers() {
    if (loading || !more) return;
    loading = true;
    const res = await fetch("/host/events/${event.id}/cover-photos?offset=" + loaded);
    loading = false;
    if (!res.ok) return;
    const page = await res.json();
    more = page.more;
    loaded += page.ids.length;
    for (const id of page.ids) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "tile";
      tile.setAttribute("aria-label", "Use this photo");
      if (id === welcomeForm.cover.value) tile.setAttribute("aria-current", "true");
      const img = document.createElement("img");
      img.src = photoBase + id + "/thumb";
      img.alt = "";
      img.loading = "lazy";
      tile.append(img);
      tile.addEventListener("click", () => chooseCover(id));
      coverGrid.append(tile);
    }
    if (more && coverGrid.scrollHeight <= coverGrid.clientHeight) loadCovers();
  }
  function chooseCover(id) {
    welcomeForm.cover.value = id;
    welcomeForm.submit();
  }
  coverChange.addEventListener("click", () => {
    openSheet(coverSheet);
    loadCovers();
  });
  document.getElementById("cover-none").addEventListener("click", () => chooseCover(""));
  coverGrid.addEventListener("scroll", () => {
    if (coverGrid.scrollTop + coverGrid.clientHeight >= coverGrid.scrollHeight - 200) loadCovers();
  });
}
const revokeForm = document.querySelector(".revoke");
const revokeSheet = document.getElementById("revoke-sheet");
revokeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  openSheet(revokeSheet);
});
document.getElementById("revoke-confirm").addEventListener("click", () => revokeForm.submit());
document.querySelector(".approval input").addEventListener("change", (e) => e.target.form.requestSubmit());
document.querySelector(".faces input").addEventListener("change", (e) => e.target.form.requestSubmit());
document.querySelector(".protect input[role=switch]").addEventListener("change", (e) => {
  const pw = e.target.form.querySelector(".pw");
  const field = pw.querySelector("input");
  if (!e.target.checked) return e.target.form.requestSubmit();
  pw.hidden = false;
  field.disabled = false;
  field.required = true;
  field.focus();
});
const readout = document.getElementById("hour-readout");
for (const bar of document.querySelectorAll(".hours .bar")) {
  const show = () => { readout.textContent = bar.dataset.label; };
  bar.addEventListener("mouseenter", show);
  bar.addEventListener("focus", show);
}
document.querySelector(".print").addEventListener("click", () => print());
document.querySelector(".copy").addEventListener("click", async (e) => {
  await navigator.clipboard.writeText(e.currentTarget.dataset.link);
  const toast = document.getElementById("toast");
  toast.textContent = "Copied";
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 1500);
});
if (navigator.share) {
  const button = document.querySelector(".share");
  button.hidden = false;
  button.addEventListener("click", () => {
    navigator.share({ title: button.dataset.name, text: button.dataset.name, url: button.dataset.link }).catch(() => {});
  });
}
</script>
</body>
</html>`);
}

const FACES_PATH_PATTERN = /^\/host\/events\/(\d+)\/faces$/;

async function setFaces(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const enabled = form.get("faces") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ? AND host_email = ?")
    .bind(enabled, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setApproval(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const required = form.get("approval") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET approval_required = ? WHERE id = ? AND host_email = ?")
    .bind(required, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function reviewPhoto(request: Request, env: Env, id: string, target: string, action: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`).bind(id, email).first<EventRow>();
  if (!event) return notFound();
  const back = new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
  if (action === "approve") {
    const approved = await env.DB.prepare("UPDATE photos SET approved = 1 WHERE event_id = ? AND approved = 0 AND (? = 'all' OR id = ?)")
      .bind(event.id, target, target)
      .run();
    return approved.meta.changes === 0 && target !== "all" ? notFound() : back;
  }
  if (target === "all") return notFound();
  const pending = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND approved = 0").bind(target, event.id).first();
  if (!pending) return notFound();
  const removed = await removePhoto(env, event, target);
  return removed.status === 204 ? back : removed;
}

async function coverPhotos(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`).bind(id, email).first<EventRow>();
  if (!event) return notFound();
  const offset = Math.max(0, Number.parseInt(new URL(request.url).searchParams.get("offset") ?? "0", 10) || 0);
  const rows = (
    await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?")
      .bind(event.id, COVER_PAGE_SIZE + 1, offset)
      .all<{ id: string }>()
  ).results;
  return Response.json({ ids: rows.slice(0, COVER_PAGE_SIZE).map((r) => r.id), more: rows.length > COVER_PAGE_SIZE });
}

async function setWelcome(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const note = String(form.get("note") ?? "").trim();
  if ([...note].length > WELCOME_NOTE_MAX) return badRequest(`The welcome note must be ${WELCOME_NOTE_MAX} characters or fewer.`);
  const cover = String(form.get("cover") ?? "");
  const updated = await env.DB.prepare(
    `UPDATE events SET welcome_note = ?, cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id)
    WHERE id = ? AND host_email = ?`,
  )
    .bind(note || null, cover, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setPassword(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const done = new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
  if (form.get("protect") !== "1") {
    const cleared = await env.DB.prepare(
      "UPDATE events SET password_hash = NULL, password_salt = NULL, password_version = password_version + 1 WHERE id = ? AND host_email = ?",
    )
      .bind(id, email)
      .run();
    return cleared.meta.changes === 0 ? notFound() : done;
  }
  const password = String(form.get("password") ?? "");
  if (password.length === 0) return done;
  if (password.length < PASSWORD_MIN) return badRequest(`The password must be at least ${PASSWORD_MIN} characters.`);
  if (password.length > PASSWORD_MAX) return badRequest(`The password must be ${PASSWORD_MAX} characters or fewer.`);
  const salt = randomToken();
  const updated = await env.DB.prepare(
    "UPDATE events SET password_hash = ?, password_salt = ?, password_version = password_version + 1 WHERE id = ? AND host_email = ?",
  )
    .bind(await hashPassword(password, salt), salt, id, email)
    .run();
  return updated.meta.changes === 0 ? notFound() : done;
}

const REVOKE_PATH_PATTERN =/^\/host\/events\/(\d+)\/revoke$/;

async function revokeLink(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const [updated] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ? AND host_email = ?").bind(newShareToken(), id, email),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id IN (SELECT id FROM events WHERE id = ? AND host_email = ?)").bind(id, email),
  ]);
  if (updated!.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function extendEvent(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const owned = await env.DB.prepare("SELECT extended FROM events WHERE id = ? AND host_email = ?")
    .bind(id, email)
    .first<{ extended: number }>();
  if (!owned) return notFound();
  if (owned.extended) return badRequest("This event has already been extended once.", 409);
  await env.DB.prepare(
    `UPDATE events SET expires_at = COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) + ${EVENT_LIFETIME_MS}, extended = 1 WHERE id = ? AND extended = 0`,
  )
    .bind(id)
    .run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

function getCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function sessionEmail(request: Request, env: Env): Promise<string | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await hashToken(token), Date.now())
    .first<{ email: string }>();
  return row?.email ?? null;
}

function loginPage(): Response {
  return hostAuthPage("Sign in", "We'll email you a link to manage your events.", `<form method="post" action="/login">
<label>Email <input type="email" name="email" required autocomplete="email"></label>
<button type="submit">Email me a sign-in link</button>
</form>`);
}

async function sendLoginEmail(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return html("<!DOCTYPE html><title>Sign in</title><p>Please enter a valid email address.</p>", 400);
  }

  const token = randomToken();
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(token), email, Date.now() + LOGIN_TOKEN_TTL_MS)
    .run();

  const link = `${new URL(request.url).origin}/login/verify?token=${token}`;
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: email,
      subject: "Your sign-in link",
      text: `Open this link to sign in. It works once and expires in 15 minutes.\n\n${link}`,
    }),
  });
  if (!sent.ok) {
    return html("<!DOCTYPE html><title>Sign in</title><p>We couldn't send the email. Please try again.</p>", 502);
  }
  return hostAuthPage("Check your email", "We sent you a sign-in link.", `<p><a href="/login">Use a different email</a></p>`);
}

async function verifyLogin(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
  )
    .bind(Date.now(), await hashToken(token), Date.now())
    .first<{ email: string }>();
  if (!row) {
    return html('<!DOCTYPE html><title>Link expired</title><p>This link is invalid, expired or already used. <a href="/login">Try again</a>.</p>', 400);
  }

  const session = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(session), row.email, Date.now() + SESSION_TTL_S * 1000)
    .run();
  return new Response(null, {
    status: 302,
    headers: { location: "/host", "set-cookie": sessionCookie(session, SESSION_TTL_S) },
  });
}

const EVENT_NAME_MAX = 200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const values = { name, date };
  if (!name) return newEventPage("Please enter an event name.", values, 400);
  if (name.length > EVENT_NAME_MAX) {
    return newEventPage(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`, values, 400);
  }
  if (!date) return newEventPage("Please choose the event date.", values, 400);
  if (!isRealDate(date)) return newEventPage("Please enter a valid event date.", values, 400);

  const now = Date.now();
  const created = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(email, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS)
    .first<{ id: number }>();
  return new Response(null, { status: 303, headers: { location: `/host/events/${created!.id}` } });
}

function newEventPage(error = "", values = { name: "", date: new Date().toISOString().slice(0, 10) }, status = 200): Response {
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>New event</title>${installHead(HOST_MANIFEST_PATH)}
${STYLES}
</head>
<body class="host">
${appBar("New event")}
<form method="post" action="/host" class="card">
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<label>Event name <input type="text" name="name" value="${escapeHtml(values.name)}" maxlength="${EVENT_NAME_MAX}" required></label>
<label>Date <input type="date" name="date" value="${escapeHtml(values.date)}" required></label>
<button type="submit">Create event</button>
</form>
</body>
</html>`, status);
}

async function hostPage(email: string, env: Env): Promise<Response> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS},
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id) AS photo_count,
      (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1) AS cover_id
    FROM events WHERE host_email = ? ORDER BY created_at DESC, id DESC`,
  )
    .bind(email)
    .all<EventCard>();
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Host</title>${installHead(HOST_MANIFEST_PATH)}
${STYLES}
<style>
a.fab { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); z-index: 2; }
a.fab svg { width: 28px; height: 28px; }
a.new-event { display: none; }
.who { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8125rem; }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
.new-sheet-hint { margin: 0 0 var(--space-sm); color: var(--muted); }
@media (min-width: 900px) {
  a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); margin-bottom: var(--space-md); border-radius: var(--radius-control); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
  .who { max-width: 20rem; }
}
</style>
</head>
<body class="host">
${appBar("Your events",`<form method="post" action="/logout" class="account"><span class="who" title="Signed in as ${escapeHtml(email)}">${escapeHtml(email)}</span><button type="submit" class="secondary">Sign out</button></form>`)}
<a class="new-event" href="/host/new">New event</a>
${events.results.length ? `<div class="events">${events.results.map(eventRow).join("\n")}</div>` : '<p class="empty">No events yet</p>'}
<a class="fab" href="/host/new" aria-label="New event"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg></a>
<dialog id="new-sheet" class="sheet" aria-labelledby="new-title">
<form method="post" action="/host">
<h2 id="new-title">New event</h2>
<p class="new-sheet-hint">You'll get a link and a QR code to share.</p>
<label>Event name <input type="text" name="name" maxlength="${EVENT_NAME_MAX}" required></label>
<label>Date <input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required></label>
<button type="submit">Create event</button>
<button type="button" class="secondary cancel">Cancel</button>
</form>
</dialog>
<script>
${HOST_SHEETS_SCRIPT}
const newSheet = document.getElementById("new-sheet");
for (const opener of document.querySelectorAll("a.fab, a.new-event")) opener.addEventListener("click", (e) => {
  e.preventDefault();
  openSheet(newSheet);
  newSheet.querySelector("input").focus();
});
</script>
</body>
</html>`);
}

async function logout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
  }
  return new Response(null, {
    status: 302,
    headers: { location: "/login", "set-cookie": sessionCookie("", 0) },
  });
}

async function sendWarning(env: Env, event: EventRow, days: number): Promise<boolean> {
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: event.host_email,
      subject: `${event.name} will be deleted on ${expiryDate(event)}`,
      text: `Your event "${event.name}" is ${days} days old and expires on ${expiryDate(event)}. After that the event and all its photos are deleted for good.\n\nYou can extend it once by another 90 days here:\n\n${SHARE_ORIGIN}/host`,
    }),
  });
  return sent.ok;
}

const DIGEST_MAX_SUBSCRIBERS = 200;
const DIGEST_MIN_GAP_MS = 20 * 60 * 60 * 1000;
const DIGEST_THUMBS = 4;

async function subscribeDigest(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "email" in data ? data.email : null;
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return badRequest("Enter a valid email address.");
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM digest_subscribers WHERE event_id = ?").bind(event.id).first<{ n: number }>();
  if (count!.n >= DIGEST_MAX_SUBSCRIBERS) return badRequest("Too many subscribers for this event.", 429);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING",
  )
    .bind(event.id, email, guestId(request, token), randomToken().slice(0, 32), now, now)
    .run();
  return new Response(null, { status: 204 });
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

async function unsubscribeDigest(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return notFound();
  await env.DB.prepare("DELETE FROM digest_subscribers WHERE token = ?").bind(token).run();
  return html("<!DOCTYPE html><title>Unsubscribed</title><p>You're unsubscribed. You won't get any more photo emails for this event.</p>");
}

type Subscriber = { id: number; email: string; token: string; last_sent_at: number; event_id: number; name: string; share_token: string; protected: number };

export async function runDigests(env: Env, now = Date.now()): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT s.id, s.email, s.token, s.last_sent_at, s.event_id, e.name, e.share_token, e.password_hash IS NOT NULL AS protected
    FROM digest_subscribers s JOIN events e ON e.id = s.event_id WHERE s.last_sent_at <= ?`,
  )
    .bind(now - DIGEST_MIN_GAP_MS)
    .all<Subscriber>();
  for (const sub of subs.results) {
    const fresh = await env.DB.prepare(
      `SELECT id FROM photos WHERE event_id = ?1 AND approved = 1 AND created_at > ?2
        AND (guest_id IS NULL OR guest_id IS NOT (SELECT guest_id FROM digest_subscribers WHERE id = ?3))
      ORDER BY created_at DESC, rowid DESC`,
    )
      .bind(sub.event_id, sub.last_sent_at, sub.id)
      .all<{ id: string }>();
    const n = fresh.results.length;
    if (n === 0) continue;
    const link = `${SHARE_ORIGIN}/e/${sub.share_token}`;
    const unsubscribe = `${SHARE_ORIGIN}/unsubscribe/${sub.token}`;
    const verb = n === 1 ? "was" : "were";
    const thumbs = sub.protected ? "" : fresh.results.slice(0, DIGEST_THUMBS).map((p) => `<img src="${link}/photos/${p.id}/thumb" width="120" alt="">`).join(" ");
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: sub.email,
        subject: `${photoCount(n)} added to ${sub.name}`,
        text: `${photoCount(n)} ${verb} added to "${sub.name}".\n\nSee them here:\n${link}\n\nUnsubscribe:\n${unsubscribe}`,
        html: `<p>${photoCount(n)} ${verb} added to "${escapeHtml(sub.name)}".</p><p>${thumbs}</p><p><a href="${link}">See them all</a></p><p><a href="${unsubscribe}">Unsubscribe</a></p>`,
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!sent.ok) continue;
    await env.DB.prepare("UPDATE digest_subscribers SET last_sent_at = ? WHERE id = ?").bind(now, sub.id).run();
  }
}

async function deleteEvent(env: Env, id: number): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.PHOTOS.list({ prefix: `events/${id}/`, cursor });
    if (page.objects.length > 0) await env.PHOTOS.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM photos WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM albums WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM face_optins WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM password_attempts WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM events WHERE id = ?").bind(id),
  ]);
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  const expired = await env.DB.prepare(`SELECT id FROM events WHERE COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) <= ?`)
    .bind(now)
    .all<{ id: number }>();
  for (const { id } of expired.results) await deleteEvent(env, id);
  await env.DB.prepare("DELETE FROM password_attempts WHERE attempted_at <= ?").bind(now - ATTEMPT_WINDOW_MS).run();

  for (const { days, column } of WARNINGS) {
    const due = await env.DB.prepare(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE ${column} IS NULL AND created_at + ? <= ? AND COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) > ?`,
    )
      .bind(days * DAY_MS, now, now)
      .all<EventRow>();
    for (const event of due.results) {
      if (!(await sendWarning(env, event, days))) continue;
      await env.DB.prepare(`UPDATE events SET ${column} = ? WHERE id = ?`).bind(now, event.id).run();
    }
  }
}

async function legacyFetch(request: Request, env: Env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    const iconRoute = request.method === "GET" ? ICON_PATHS[new URL(request.url).pathname] : undefined;
    if (iconRoute) return new Response(iconRoute.body(), { headers: { "content-type": iconRoute.type, "cache-control": "public, max-age=86400" } });
    if (route === `GET ${HOST_MANIFEST_PATH}`) return manifestResponse(APP_NAME, "/host", "/");
    const eventManifestMatch = EVENT_MANIFEST_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (eventManifestMatch && request.method === "GET") return eventManifest(env, eventManifestMatch[1]!);
    const hostEventMatch = HOST_EVENT_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (hostEventMatch && request.method === "GET") return hostEventPage(request, env, hostEventMatch[1]!);
    const cardsMatch = CARDS_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (cardsMatch && request.method === "GET") return cardsPage(request, env, cardsMatch[1]!);
    const revokeMatch = REVOKE_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (revokeMatch && request.method === "POST") return revokeLink(request, env, revokeMatch[1]!);
    const facesMatch = FACES_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (facesMatch && request.method === "POST") return setFaces(request, env, facesMatch[1]!);
    const approvalMatch = APPROVAL_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (approvalMatch && request.method === "POST") return setApproval(request, env, approvalMatch[1]!);
    const reviewMatch = REVIEW_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (reviewMatch && request.method === "POST") return reviewPhoto(request, env, reviewMatch[1]!, reviewMatch[2]!, reviewMatch[3]!);
    const coverPhotosMatch = COVER_PHOTOS_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (coverPhotosMatch && request.method === "GET") return coverPhotos(request, env, coverPhotosMatch[1]!);
    const welcomeMatch = WELCOME_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (welcomeMatch && request.method === "POST") return setWelcome(request, env, welcomeMatch[1]!);
    const passwordSetMatch = HOST_PASSWORD_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (passwordSetMatch && request.method === "POST") return setPassword(request, env, passwordSetMatch[1]!);
    const extendMatch =EXTEND_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (extendMatch && request.method === "POST") return extendEvent(request, env, extendMatch[1]!);
    const url = new URL(request.url);
    const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(url.pathname);
    if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);
    const passwordMatch = PASSWORD_PATH_PATTERN.exec(url.pathname);
    if (passwordMatch) return submitPassword(request, env, passwordMatch[1]!);
    const blocked = await passwordGate(request, env, url.pathname);
    if (blocked) return blocked;
    const deleteMatch = PHOTO_DELETE_PATH_PATTERN.exec(url.pathname);
    if (deleteMatch) {
      return request.method === "POST" ? deletePhoto(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
    }
    const guestFacesMatch = GUEST_FACES_PATH_PATTERN.exec(url.pathname);
    if (guestFacesMatch) return setGuestFaces(request, env, guestFacesMatch[1]!);
    const digestMatch = DIGEST_PATH_PATTERN.exec(url.pathname);
    if (digestMatch) return subscribeDigest(request, env, digestMatch[1]!);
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
    if (slideshowMatch) {
      if (request.method !== "GET") return notFound();
      return slideshowMatch[2] ? slideshowPhotos(env, slideshowMatch[1]!) : slideshowPage(env, slideshowMatch[1]!);
    }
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
app.get("/host", async (c) => {
  const email = await sessionEmail(c.req.raw, c.env);
  if (!email) return Response.redirect(new URL("/login", c.req.url).href, 302);
  return hostPage(email, c.env);
});
app.get("/host/new", async (c) => {
  if (!(await sessionEmail(c.req.raw, c.env))) return Response.redirect(new URL("/login", c.req.url).href, 302);
  return newEventPage();
});
app.post("/host", (c) => createEvent(c.req.raw, c.env));
app.post("/logout", (c) => logout(c.req.raw, c.env));
app.all("*", (c) => legacyFetch(c.req.raw, c.env));

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExpiry(env).then(() => runDigests(env)));
  },
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
