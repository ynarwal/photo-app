import { Hono } from "hono";
import qrcode from "qrcode-generator";
import { ICON_180_BASE64, ICON_512_BASE64 } from "./icons";
import { zipStream } from "./zip";

const APP_NAME = "Photos";
const STYLES = `<style>
:root { color-scheme: dark; --bg: #000; --fg: #e7e9ea; --muted: #71767b; --line: #2f3336; --accent: #1d9bf0; --accent-fg: #000; --warn: #ffb020; }
@media (prefers-color-scheme: light) { :root { color-scheme: light; --bg: #fff; --fg: #0f1419; --muted: #536471; --line: #cfd9de; --accent: #1470b4; --accent-fg: #fff; --warn: #b45309; } }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
body { font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0 auto; padding: 16px 16px calc(88px + env(safe-area-inset-bottom)); max-width: 40rem; overflow-wrap: anywhere; background: var(--bg); color: var(--fg); }
a { color: var(--accent); }
section.event { border-top: 1px solid var(--line); }
.appbar + section.event { border-top: 0; }
a.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 8px 0; color: var(--fg); text-decoration: none; }
a.row .cover { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; color: var(--muted); }
a.row .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
a.row strong { font-size: 17px; }
a.row small { color: var(--muted); font-size: 13px; }
a.row .chev { flex: none; color: var(--muted); }
.warn { color: var(--warn); }
#expiry-banner { display: flex; align-items: center; gap: 8px; margin: 8px 0; padding: 4px 4px 4px 12px; border: 1px solid var(--warn); border-radius: 8px; font-size: 14px; }
#expiry-banner[hidden] { display: none; }
#expiry-banner span { flex: 1; }
#expiry-banner a { color: var(--accent); }
#expiry-banner button { flex: none; background: transparent; color: var(--fg); border: 0; min-width: 44px; }
form.card, div.card { border: 1px solid var(--line); border-radius: 16px; padding: 4px 16px 12px; margin: 16px 0; }
button.danger { background: transparent; color: #f4212e; border-color: #f4212e; }
label { display: block; margin: 12px 0; }
input, button { font: inherit; font-size: 16px; min-height: 44px; padding: 8px 12px; }
input:not([type="checkbox"]) { display: block; width: 100%; margin-top: 4px; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
input:focus { outline: none; border-color: var(--accent); }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
input[role="switch"] { appearance: none; position: relative; flex: none; width: 52px; height: 32px; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 999px; background: var(--line); cursor: pointer; transition: background 0.15s; }
input[role="switch"]::before { content: ""; position: absolute; top: 3px; left: 3px; width: 26px; height: 26px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4); transition: transform 0.15s; }
input[role="switch"]:checked { background: var(--accent); }
input[role="switch"]:checked::before { transform: translateX(20px); }
input[role="switch"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
input[type="file"] { padding: 8px 0; }
input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }
input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }
button { cursor: pointer; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; padding: 8px 20px; }
button.secondary, button.copy, button.share { background: transparent; color: var(--accent); }
button:focus-visible, a.cta:focus-visible, a.pill:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
summary, a { display: inline-flex; align-items: center; min-height: 44px; }
form button, p button { width: 100%; margin: 4px 0; }
button.open { width: 100%; min-height: 0; padding: 0; border: 0; border-radius: 0; background: none; margin: 0; }
button.open img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
figure { margin: 0; }
small.pending { display: block; padding: 2px 8px; color: var(--muted); font-size: 12px; }
.pending-photo { display: flex; align-items: center; gap: 8px; padding: 8px 0; }
.pending-photo img { width: 56px; height: 56px; border-radius: 8px; object-fit: cover; }
.pending-photo span { flex: 1; min-width: 0; }
#tabs { display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 8px; }
.tab { flex: none; width: auto; margin: 0; min-height: 36px; padding: 4px 14px; background: transparent; color: var(--fg); border-color: var(--line); font-size: 14px; }
.tab[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
#album-tools { display: flex; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#album-tools button { width: auto; margin: 0; min-height: 36px; padding: 4px 14px; font-size: 14px; }
#view .mine { display: flex; align-items: center; gap: 6px; margin: 0; min-height: 44px; font-size: 14px; }
#view { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0; }
#toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#toolbar #tabs, #toolbar #album-tools { padding: 0; max-width: 100%; }
#digest { display: block; margin: 16px 0; padding: 12px 16px; }
#digest label { margin: 0 0 4px; }
#digest .row { display: flex; gap: 8px; align-items: center; }
#digest input { flex: 1; min-width: 0; max-width: none; margin: 0; }
#digest button { flex: none; width: auto; margin: 0; }
#digest p { margin: 4px 0 0; }
#sort, #by { height: 44px; min-height: 44px; max-width: 12rem; font: inherit; font-size: 16px; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 999px; padding: 0 12px; }
#album { height: 44px; min-height: 44px; max-width: 12rem; font: inherit; font-size: 16px; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 999px; padding: 0 12px; }
button.like { display: inline-flex; align-items: center; gap: 4px; min-height: 32px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); font-size: 13px; font-weight: 400; }
button.like svg { width: 16px; height: 16px; }
button.like[aria-pressed="true"] { color: #f91880; }
button.like[aria-pressed="true"] svg { fill: currentColor; }
button.star { display: inline-flex; align-items: center; min-height: 32px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); }
button.star svg { width: 16px; height: 16px; }
button.star[aria-pressed="true"] { color: #f5a623; }
button.star[aria-pressed="true"] svg { fill: currentColor; }
#viewer .pill.star { color: #fff; }
#viewer .pill.star[aria-pressed="true"] { color: #f5a623; }
#viewer .pill.like { width: auto; min-width: 44px; padding: 0 12px; color: #fff; font-size: 14px; }
#viewer .pill.like[aria-pressed="true"] { color: #f91880; }
#comments { max-height: 30vh; overflow-y: auto; padding: 0 16px; font-size: 14px; }
#comments p { margin: 4px 0; }
#comments .by { font-weight: 700; margin-right: 6px; }
#comments button { min-height: 32px; margin: 0 0 0 6px; padding: 0 10px; font-size: 12px; }
#comment-form { display: flex; gap: 8px; padding: 8px 16px 0; }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; margin: 0; background: #1c1c1e; color: #fff; border: 1px solid #8e8e93; }
#comment-form input::placeholder { color: #aeaeb2; }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; }
img { max-width: 100%; }
body.auth { display: flex; flex-direction: column; justify-content: center; min-height: 100vh; padding-bottom: 16px; max-width: 24rem; text-align: center; }
body.auth .wordmark { margin: 0; font-weight: 700; font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
body.auth form { text-align: left; border: 1px solid var(--line); border-radius: 16px; padding: 4px 16px 12px; margin: 16px 0; }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 3; display: flex; align-items: center; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex: 1; font-weight: 700; }
#selectbar button { width: auto; min-height: 44px; margin: 0; }
#select-toggle { width: auto; min-height: 44px; margin: 0; padding: 0 8px; border: 0; font-size: 14px; font-weight: 700; }
body.selecting #bar { display: none; }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
figure.selected { outline: 3px solid var(--accent); outline-offset: -3px; }
figure.selected img { opacity: 0.6; }
#grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 2px; }
#viewer { max-width: 100vw; max-height: 100vh; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: #000; color: #fff; }
#viewer .col { position: relative; display: flex; flex-direction: column; height: 100%; }
#viewer .nav { display: flex; gap: 8px; padding: 8px; }
#viewer .nav button { flex: 1; min-height: 44px; margin: 0; }
#viewer .round { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 28px; line-height: 1; }
#viewer .info { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
#viewer #who { font-weight: 700; min-width: 0; }
#viewer .actions { display: flex; gap: 8px; align-items: center; }
#viewer .pill { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: #fff; }
#viewer .pill svg { width: 22px; height: 22px; }
#stage { flex: 1; min-height: 0; display: flex; touch-action: none; }
#full { flex: 1; min-width: 0; object-fit: contain; width: 100%; }
#top { position: sticky; top: 0; z-index: 1; margin: 0 -16px 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: color-mix(in srgb, var(--bg) 80%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.appbar { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; margin: -16px -16px 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: color-mix(in srgb, var(--bg) 80%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.appbar h1 { flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 1.3; }
.appbar .back { justify-content: center; flex: none; width: 44px; margin-left: -12px; border-radius: 50%; color: var(--fg); }
.appbar .back svg { width: 24px; height: 24px; }
.appbar form { margin: 0; }
.appbar button { width: auto; min-height: 44px; margin: 0; padding: 0 8px; border: 0; font-size: 14px; }
#top { display: flex; align-items: center; gap: 8px; }
#top .title { flex: 1; min-width: 0; }
#top h1 { margin: 0; font-size: 20px; line-height: 1.3; overflow-wrap: anywhere; }
#top .actions { display: flex; align-items: center; gap: 4px; flex: none; }
#top .actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 8px; font-size: 14px; font-weight: 700; color: var(--fg); text-decoration: none; }
#me { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: transparent; color: var(--fg); font-size: 16px; font-weight: 700; text-transform: uppercase; }
#me-sheet { max-width: 24rem; width: calc(100% - 32px); border: 1px solid var(--line); border-radius: 16px; background: var(--bg); color: var(--fg); }
#count { margin: 0; color: var(--muted); font-size: 13px; }
.banner { display: block; width: 100%; height: 96px; object-fit: cover; border-radius: 12px; margin: 0 0 8px; background: var(--line); }
.welcome { margin: 0 0 8px; font-size: 14px; overflow-wrap: anywhere; }
#bar { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 32px); z-index: 2; }
#status, #uploads li { margin: 0; padding: 8px 16px; border-radius: 999px; background: var(--bg); border: 1px solid var(--line); color: var(--fg); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#uploads { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
#uploads button { min-height: 32px; padding: 2px 12px; margin-left: 8px; }
#add { width: 56px; height: 56px; min-height: 56px; padding: 0; margin: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#add svg { width: 28px; height: 28px; }
body.landing { max-width: 32rem; }
.landing h1 { font-size: 32px; line-height: 1.15; margin: 24px 0 12px; }
.landing h2 { font-size: 20px; margin: 24px 0 4px; }
.landing ol { padding-left: 24px; margin: 0; }
.landing li { margin: 8px 0; }
a.cta { display: inline-flex; justify-content: center; padding: 0 24px; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; text-decoration: none; }
.phone { width: 14rem; margin: 16px auto; border: 8px solid var(--line); border-radius: 36px; background: var(--bg); }
@media (prefers-color-scheme: light) { .phone { border-color: var(--muted); } }
.screen { position: relative; border-radius: 28px; overflow: hidden; padding: 12px 6px 6px; background: var(--bg); }
.phone header { display: flex; align-items: flex-start; justify-content: space-between; gap: 4px; padding: 0 6px 8px; font-size: 13px; }
.phone header div { display: flex; flex-direction: column; min-width: 0; }
.phone header span { color: var(--muted); font-size: 12px; }
.phone .pill { flex: none; padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 10px; }
.phone .add { position: absolute; right: 10px; bottom: 10px; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
.phone .add svg { width: 16px; height: 16px; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.tiles i { aspect-ratio: 1; }
.landing footer { margin-top: 16px; color: var(--muted); }
@media (min-width: 48rem) { body.landing { max-width: 52rem; padding-top: 10vh; } .phone { width: 18rem; margin: 32px auto; } .landing main { display: grid; grid-template-columns: 1fr auto; gap: 32px; align-items: center; } .landing main > div:first-child { max-width: 32rem; } }
@media (min-width: 480px) { form button, p button { width: auto; } input:not([type="checkbox"]) { max-width: 28rem; } }
</style>`;

const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";
const LANDING_TILES = [
  "color-mix(in srgb, var(--accent) 70%, var(--bg))",
  "color-mix(in srgb, var(--fg) 40%, var(--bg))",
  "color-mix(in srgb, var(--muted) 60%, var(--bg))",
  "var(--accent)",
  "color-mix(in srgb, var(--accent) 35%, var(--bg))",
  "color-mix(in srgb, var(--fg) 65%, var(--bg))",
  "var(--muted)",
  "color-mix(in srgb, var(--accent) 50%, var(--fg))",
  "color-mix(in srgb, var(--fg) 25%, var(--bg))",
  "color-mix(in srgb, var(--accent) 50%, var(--muted))",
  "color-mix(in srgb, var(--muted) 35%, var(--bg))",
  "color-mix(in srgb, var(--accent) 20%, var(--fg))",
];

const BACK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`;

function appBar(title: string, right = ""): string {
  const back = right ? "" : `<a class="back" href="/host" aria-label="Your events">${BACK_ICON}</a>`;
  return `<header class="appbar">${back}<h1>${escapeHtml(title)}</h1>${right}</header>`;
}

function landingPage(isHost: boolean): string {
  const tiles = LANDING_TILES.map((fill) => `<i style="background:${fill}"></i>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos: one link for everyone's photos</title>
<meta name="description" content="${LANDING_SUBHEAD}">
${STYLES}
</head>
<body class="landing">
<main>
<div>
<h1>One link for everyone's photos.</h1>
<p>${LANDING_SUBHEAD}</p>
<p><a class="cta" href="${isHost ? "/host" : "/login"}">${isHost ? "Your events" : "Create an event"}</a></p>
${isHost ? "" : `<p><small>Already have an event? <a href="/login">Sign in</a></small></p>`}
<h2>How it works</h2>
<ol>
<li>Create an event and print its QR code.</li>
<li>Guests scan it and add photos from their camera roll.</li>
<li>Everyone sees every photo and can download them all.</li>
</ol>
<p><small style="color:var(--muted)">Looking for an event? Open the link or QR code your host shared.</small></p>
</div>
<div class="phone" aria-hidden="true">
<div class="screen">
<header><div><strong>Sam and Alex's wedding</strong><span>12 photos</span></div><b class="pill">Download all</b></header>
<div class="tiles">${tiles}</div>
<b class="add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></b>
</div>
</div>
</main>
<footer><small>Events and their photos are deleted after 90 days. The host gets a warning email first and can extend once. Only people with the link can see them.</small></footer>
</body>
</html>`;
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

export function expiryBanner(event: EventRow, now = Date.now()): string {
  if (event.expires_at - now > EXPIRY_WARNING_DAYS * DAY_MS) return "";
  return `<div id="expiry-banner" role="status" hidden><span>Photos will be deleted on ${formatEventDate(expiryDate(event), now)}. <a href="/e/${event.share_token}/photos.zip" download>Download them now.</a></span><button type="button" id="expiry-dismiss" aria-label="Dismiss">×</button></div>`;
}

const GUEST_COOKIE = "guest_name";
const GUEST_NAME_MAX = 100;
const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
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
  return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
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

const THEME_DARK = "#000000";
const THEME_LIGHT = "#ffffff";
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1d9bf0"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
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

function photoFigure(event: EventRow, photo: PhotoRow, isHost: boolean): string {
  return `<figure data-album="${photo.album_id ?? ""}"${photo.pending === 1 ? ' data-pending="1"' : ""}${photo.mine === 1 ? ' data-mine="1"' : ""}${photo.starred === 1 ? ' data-starred="1"' : ""}><button type="button" class="open" data-id="${photo.id}" data-name="${escapeHtml(photo.guest_name)}"><img src="/e/${event.share_token}/photos/${photo.id}/thumb" loading="lazy" alt="Photo by ${escapeHtml(photo.guest_name)}"></button>${photo.pending === 1 ? PENDING_LABEL : ""}${likeButton(photo.liked === 1, photo.likes)}${isHost ? starButton(photo.starred === 1) : ""}</figure>`;
}

function photoCount(n: number): string {
  return `${n} ${n === 1 ? "photo" : "photos"}`;
}

const SORTS = ["newest", "oldest", "liked"] as const;
type Sort = (typeof SORTS)[number];
const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

async function eventPage(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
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
  const note = welcome?.note ? `<p class="welcome">${escapeHtml(welcome.note).replace(/\r?\n/g, "<br>")}</p>` : "";
  return html(`${eventHead(event.name, event.share_token)}
<body>
<header id="top">
<div class="title">
<h1>${escapeHtml(event.name)}</h1>
<p id="count">${escapeHtml(eventDate)} · ${photoCount(photos.results.length)}</p>
</div>
<div class="actions">
${isHost ? `<a id="manage" href="/host/events/${event.id}">Manage</a>` : ""}
<button type="button" id="select-toggle" class="secondary">Select</button>
<a id="download-all" href="/e/${event.share_token}/photos.zip" download>Download all</a>
<button type="button" id="me" aria-label="Change name, now ${escapeHtml(name)}">${escapeHtml([...name][0] ?? "?")}</button>
</div>
</header>
<dialog id="me-sheet">
${nameForm(event, name, "", "Save")}
<button type="button" id="me-close" class="secondary">Cancel</button>
</dialog>
${expiryBanner(event)}
${cover}${note}
<div id="toolbar">
<nav id="tabs">
<button type="button" class="tab" data-album="" aria-pressed="true">All photos</button>
${photos.results.some((p) => p.starred === 1) ? '<button type="button" class="tab" data-album="starred" aria-pressed="false">Highlights</button>' : ""}
${albums.map((a) => `<button type="button" class="tab" data-album="${a.id}" aria-pressed="false">${escapeHtml(a.name)}</button>`).join("\n")}
</nav>
<form id="view" method="get">
<select id="sort" name="sort" aria-label="Sort photos">
<option value="newest"${sort === "newest" ? " selected" : ""}>Newest</option>
<option value="oldest"${sort === "oldest" ? " selected" : ""}>Oldest</option>
<option value="liked"${sort === "liked" ? " selected" : ""}>Most liked</option>
</select>
<select id="by" name="by" aria-label="Filter by uploader"${uploaders.length ? "" : " hidden"}>
<option value="">Everyone</option>
${uploaders.map((u) => `<option value="${escapeHtml(u.guest_name)}"${u.guest_name === by ? " selected" : ""}>${escapeHtml(u.guest_name)}</option>`).join("\n")}
</select>
<label class="mine"><input type="checkbox" id="mine" name="mine" value="1"${mine ? " checked" : ""}> Mine</label>
</form>
${isHost ? `<div id="album-tools">
<button type="button" id="album-new" class="secondary">New album</button>
<button type="button" id="album-rename" class="secondary" hidden>Rename album</button>
<button type="button" id="album-delete" class="secondary" hidden>Delete album</button>
</div>` : ""}
</div>
<div id="grid">
${photos.results.map((p) => photoFigure(event, p, isHost)).join("\n")}
</div>
<form id="digest" class="card" hidden>
<label for="digest-email">Email me when new photos are added</label>
<div class="row"><input type="email" id="digest-email" required autocomplete="email" maxlength="254"><button type="submit">Notify me</button></div>
<p id="digest-status" role="status"></p>
</form>
<dialog id="viewer">
<div class="col">
<button type="button" id="close" class="round" aria-label="Close">×</button>
<div id="stage">
<img id="full" alt="" draggable="false">
</div>
<div class="nav">
<button type="button" id="prev" class="secondary">Previous</button>
<button type="button" id="next" class="secondary">Next</button>
</div>
<div id="comments"></div>
<form id="comment-form">
<input type="text" id="comment-input" maxlength="${COMMENT_MAX}" placeholder="Add a comment…" aria-label="Add a comment" required>
<button type="submit">Post</button>
</form>
<div class="info">
<span id="who"></span>
<div class="actions">
<button type="button" id="like-full" class="pill like" aria-pressed="false" aria-label="Like">${HEART}<span class="n">0</span></button>
${isHost ? `<button type="button" id="star-full" class="pill star" aria-pressed="false" aria-label="Highlight">${STAR}</button>` : ""}
${deleteButton(!isHost)}
<a id="download" class="pill" href="#" download aria-label="Download"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg></a>
</div>
</div></div>
</dialog>
<div id="selectbar" hidden>
<span id="selected-count">0 selected</span>
<button type="button" id="selected-download" disabled>Download</button>
<button type="button" id="selected-share" class="secondary" hidden>Share</button>
</div>
<div id="bar">
<p id="status" role="status" hidden></p>
<ul id="uploads"></ul>
<select id="album" aria-label="Album for new photos"${albums.length ? "" : " hidden"}>
<option value="">All photos</option>
${albums.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join("\n")}
</select>
<input type="file" id="pick" accept="image/*" multiple hidden>
<button type="button" id="add" aria-label="Add photos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
</div>
<script>
const IS_HOST = ${isHost};
const GUEST = ${JSON.stringify(name).replace(/</g, "\\u003c")};
const SORT = ${JSON.stringify(sort)};
const BY = ${JSON.stringify(by).replace(/</g, "\\u003c")};
const EVENT_DATE = ${JSON.stringify(eventDate).replace(/</g, "\\u003c")};
const expiryBanner = document.getElementById("expiry-banner");
if (expiryBanner) {
  const key = "expiry-dismissed-${event.share_token}";
  expiryBanner.hidden = sessionStorage.getItem(key) === "1";
  document.getElementById("expiry-dismiss").addEventListener("click", () => { sessionStorage.setItem(key, "1"); expiryBanner.hidden = true; });
}
const meSheet = document.getElementById("me-sheet");
document.getElementById("me").addEventListener("click", () => meSheet.showModal());
document.getElementById("me-close").addEventListener("click", () => meSheet.close());
const grid = document.getElementById("grid");
const albumSelect = document.getElementById("album");
const tabs = [...document.querySelectorAll("#tabs .tab")];
let activeAlbum = "";
function selectAlbum(id) {
  activeAlbum = tabs.some((t) => t.dataset.album === id) ? id : "";
  for (const t of tabs) t.setAttribute("aria-pressed", String(t.dataset.album === activeAlbum));
  for (const f of grid.children) f.hidden = activeAlbum === "starred" ? f.dataset.starred !== "1" : activeAlbum !== "" && f.dataset.album !== activeAlbum;
  albumSelect.value = activeAlbum;
  for (const b of document.querySelectorAll("#album-rename, #album-delete")) b.hidden = activeAlbum === "" || activeAlbum === "starred";
  history.replaceState(null, "", activeAlbum ? "#album-" + activeAlbum : location.pathname + location.search);
  updateCount();
}
for (const s of document.querySelectorAll("#view select, #mine")) s.addEventListener("change", () => {
  const url = new URL(location.href);
  url.searchParams.set("sort", document.getElementById("sort").value);
  url.searchParams.set("by", document.getElementById("by").value);
  if (document.getElementById("mine").checked) url.searchParams.set("mine", "1"); else url.searchParams.delete("mine");
  location.href = url;
});
for (const t of tabs) t.addEventListener("click", () => selectAlbum(t.dataset.album));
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
    added.addEventListener("click", () => selectAlbum("starred"));
    tabs[0].after(added);
    tabs.splice(1, 0, added);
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
function updateCount() {
  const n = [...grid.children].filter((f) => !f.hidden).length;
  document.getElementById("count").textContent = EVENT_DATE + " · " + n + (n === 1 ? " photo" : " photos");
}
function addPhoto(id, pending) {
  const figure = document.createElement("figure");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "open";
  button.dataset.id = id;
  const img = document.createElement("img");
  img.src = "/e/${event.share_token}/photos/" + id + "/thumb";
  img.alt = "Photo by " + GUEST;
  button.append(img);
  button.dataset.name = GUEST;
  figure.dataset.album = albumSelect.value;
  figure.dataset.mine = "1";
  figure.hidden = activeAlbum === "starred" || (activeAlbum !== "" && figure.dataset.album !== activeAlbum) || (BY !== "" && BY !== GUEST);
  figure.append(button);
  if (pending) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(PENDING_LABEL)});
  figure.insertAdjacentHTML("beforeend", ${JSON.stringify(likeButton(false, 0))});
  if (IS_HOST) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(starButton(false))});
  if (SORT === "oldest") grid.append(figure); else grid.prepend(figure);
  updateCount();
}
const viewer = document.getElementById("viewer");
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
}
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
      if (res.ok) row.remove();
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
  if (current.dataset.id === id) document.getElementById("comments").append(commentRow(id, await res.json()));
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
    figure.classList.toggle("selected");
    syncSelection();
    return;
  }
  const star = e.target.closest("button.star");
  if (star) { toggleStar(star.closest("figure")); return; }
  const like = e.target.closest("button.like");
  if (like) { toggleLike(like.closest("figure")); return; }
  const button = e.target.closest("button.open");
  if (!button) return;
  show(button);
  viewer.showModal();
});
document.getElementById("delete").addEventListener("click", async () => {
  if (!confirm(IS_HOST ? "Delete this photo for everyone? This can't be undone." : "Delete your photo? This can't be undone.")) return;
  const res = await fetch("/e/${event.share_token}/photos/" + current.dataset.id + "/delete", { method: "POST" });
  if (!res.ok) { alert("Couldn't delete the photo."); return; }
  current.closest("figure").remove();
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
const SWIPE_DISTANCE = 50;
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
});
viewer.addEventListener("close", () => full.removeAttribute("src"));
const THUMB_SIZE = 400;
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
const list = document.getElementById("uploads");
const status = document.getElementById("status");
const pick = document.getElementById("pick");
document.getElementById("add").addEventListener("click", () => pick.click());
let queue = Promise.resolve();
let total = 0;
let finished = 0;
let failed = 0;
function showStatus() {
  status.hidden = false;
  if (finished < total) status.textContent = "Uploading " + (finished + 1) + " of " + total;
  else status.textContent = failed ? failed + " failed. Tap Retry." : "All " + total + " uploaded";
}
function run(file) {
  queue = queue.then(async () => {
    const ok = await upload(file);
    finished++;
    if (!ok) failed++;
    showStatus();
  });
}
pick.addEventListener("change", (e) => {
  if (finished === total) { total = 0; finished = 0; failed = 0; }
  const files = [...e.target.files];
  total += files.length;
  showStatus();
  for (const file of files) run(file);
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
async function upload(file) {
  const item = document.createElement("li");
  const label = file.name + ": ";
  item.textContent = label + "preparing";
  list.append(item);
  try {
    if (!file.type.startsWith("image/")) throw new Error("not an image");
    if (file.size > ${PHOTO_MAX_BYTES}) throw new Error("over 25 MB");
    const body = new FormData();
    body.append("original", file);
    body.append("album", albumSelect.value);
    body.append("thumb", await thumbnail(file), "thumb.jpg");
    const saved = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/e/${event.share_token}/photos");
      xhr.upload.onprogress = (p) => {
        if (p.lengthComputable) item.textContent = label + Math.round((p.loaded / p.total) * 100) + "%";
      };
      xhr.onload = () => (xhr.status === 201 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText || "upload failed")));
      xhr.onerror = () => reject(new Error("network error"));
      xhr.send(body);
    });
    addPhoto(saved.id, saved.pending);
    if (!digestDone) document.getElementById("digest").hidden = false;
    item.remove();
    return true;
  } catch (err) {
    item.textContent = label + "failed (" + err.message + ") ";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry";
    retry.addEventListener("click", () => {
      item.remove();
      failed--;
      finished--;
      showStatus();
      run(file);
    });
    item.append(retry);
    return false;
  }
}
</script>
</body>
</html>`);
}

async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = await actingName(request, env, event);
    if (!name) return namePrompt(event);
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

const SLIDESHOW_STYLES = `html, body { margin: 0; height: 100%; background: #000; color: #fff; font-family: system-ui, sans-serif; overflow: hidden; }
#stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; transition: opacity 0.8s; }
#stage img.on { opacity: 1; }
#empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; }
#empty[hidden] { display: none; }
#controls { position: fixed; left: 0; right: 0; bottom: 24px; display: flex; justify-content: center; gap: 12px; transition: opacity 0.3s; }
#controls[hidden] { display: flex; opacity: 0; pointer-events: none; }
#controls button, #controls a { font: inherit; color: #fff; background: rgba(40, 40, 40, 0.85); border: 1px solid #666; border-radius: 999px; padding: 12px 20px; text-decoration: none; }`;

const SLIDESHOW_SCRIPT = `
const SLIDE_MS = 6000, POLL_MS = 20000, HIDE_MS = 4000;
const imgs = document.querySelectorAll("#stage img");
const controls = document.getElementById("controls");
const known = new Set();
let loop = [], fresh = [], pos = 0, front = 0, paused = false, timer = null, hideTimer = null, started = false;
async function poll() {
  try {
    const res = await fetch(BASE + "/slideshow/photos", { cache: "no-store" });
    if (!res.ok) return;
    const { ids } = await res.json();
    for (const id of ids) {
      if (known.has(id)) continue;
      known.add(id);
      loop.push(id);
      if (started) fresh.push(id);
    }
    if (!started && loop.length) { started = true; document.getElementById("empty").hidden = true; advance(); }
  } catch {}
}
function advance() {
  clearTimeout(timer);
  const id = fresh.length ? fresh.shift() : loop[pos++ % loop.length];
  const back = imgs[1 - front];
  back.onload = () => { back.classList.add("on"); imgs[front].classList.remove("on"); front = 1 - front; };
  back.src = BASE + "/photos/" + id + "/original";
  if (!paused) timer = setTimeout(advance, SLIDE_MS);
}
function showControls() {
  controls.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { controls.hidden = true; }, HIDE_MS);
}
function togglePause() {
  paused = !paused;
  document.getElementById("pause").textContent = paused ? "Play" : "Pause";
  if (paused) clearTimeout(timer); else if (started) timer = setTimeout(advance, SLIDE_MS);
}
document.addEventListener("click", (e) => { if (!controls.contains(e.target)) showControls(); });
document.addEventListener("keydown", (e) => {
  showControls();
  if (e.key === "ArrowRight" && started) advance();
  if (e.key === " ") togglePause();
});
document.getElementById("pause").onclick = () => { togglePause(); showControls(); };
document.getElementById("next").onclick = () => { if (started) advance(); showControls(); };
async function keepAwake() {
  try { if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen"); } catch {}
}
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener("click", () => {
  if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
}, { once: true });
keepAwake();
poll();
setInterval(poll, POLL_MS);`;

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
  return `<a class="row" href="/host/events/${event.id}">${cover}<span class="text"><strong>${escapeHtml(event.name)}</strong><small>${formatEventDate(event.event_date)} · ${photos}</small></span><svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`;
}

const CARDS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cards$/;
const CARD_LAYOUTS = { a6: "A6 card", tent: "Tent card", a4: "A4 sign" } as const;
type CardLayout = keyof typeof CARD_LAYOUTS;
const CARD_PAGE_SIZE: Record<CardLayout, string> = { a6: "A6", tent: "A4 landscape", a4: "A4" };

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
  const face = (flip = false) => `<div class="face${flip ? " flip" : ""}">
<h2>${escapeHtml(event.name)}</h2>
<p class="when">${formatEventDate(event.event_date)}</p>
<div class="qr">${qrSvg(link)}</div>
<p class="how">Scan to add your photos, no app needed</p>
<p class="url">${escapeHtml(link.replace(/^https?:\/\//, ""))}</p>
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
.tabs { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 16px; }
.tabs a { border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; text-decoration: none; }
.tabs a[aria-current] { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
.sheet { background: #fff; color: #000; border-radius: 12px; padding: 12px; margin-top: 16px; }
.sheet.tent { display: flex; flex-direction: column; }
.face { text-align: center; padding: 16px; }
.face.flip { transform: rotate(180deg); }
.sheet.tent .face + .face { border-top: 1px dashed #000; }
.face h2 { font-size: 24px; margin: 0; }
.face p { margin: 4px 0; }
.face .qr { width: 60%; max-width: 280px; margin: 12px auto; line-height: 0; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-weight: 700; }
.face .url { font-family: ui-monospace, monospace; font-size: 14px; }
.sheet.a4 .face h2 { font-size: 48px; }
.sheet.a4 .face p { font-size: 24px; }
.sheet.a4 .face .qr { max-width: 12cm; }
@page { size: ${CARD_PAGE_SIZE[layout]}; margin: 0; }
@media print {
  body { padding: 0; max-width: none; background: #fff; }
  .noprint { display: none !important; }
  .sheet { border-radius: 0; padding: 0; margin: 0; }
  .sheet.a6 .face { padding: 8mm; }
  .sheet.tent { height: 100vh; }
  .sheet.tent .face { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .sheet.a4 .face { padding: 20mm; }
}
</style></head>
<body>
<div class="noprint">
${appBar("Print cards")}
<nav class="tabs" aria-label="Layout">${tabs}</nav>
<p class="note">Use your browser's Print, or Save as PDF.</p>
<button type="button" class="secondary print">Print</button>
</div>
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
      return `<rect x="${hour * 10 + 1}" y="${40 - h}" width="8" height="${h}" fill="currentColor"><title>${String(hour).padStart(2, "0")}:00 UTC: ${photoCount(n)}</title></rect>`;
    })
    .join("");
  const top = stats.top.length
    ? `<ol class="top">${stats.top.map((t) => `<li>${escapeHtml(t.name)} · ${photoCount(t.photos)}</li>`).join("")}</ol>`
    : "";
  return `<div class="card stats" id="stats">
<h2>Stats</h2>
<p><span id="stat-guests">${stats.guests}</span> guests · <span id="stat-photos">${stats.photos}</span> photos · <span id="stat-likes">${stats.likes}</span> likes · <span id="stat-comments">${stats.comments}</span> comments</p>
${top}
<p class="note">Uploads per hour (UTC)</p>
<svg class="hours" viewBox="0 0 240 40" width="100%" height="64" preserveAspectRatio="none" role="img" aria-label="Uploads per hour" style="color:var(--accent)">${bars}</svg>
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
  const photoIds = (await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 60").bind(event.id).all<{ id: string }>()).results;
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
  const covers = photoIds
    .map((p) => `<label class="pick"><img src="/e/${event.share_token}/photos/${p.id}/thumb" alt="Photo"><input type="radio" name="cover" value="${p.id}"${p.id === event.cover_photo_id ? " checked" : ""}></label>`)
    .join("");
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const extend = event.extended
    ? ""
    : `<form method="post" action="/host/events/${event.id}/extend" class="extend"><button type="submit" class="secondary">Extend by 90 days</button></form>`;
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
.linkrow button.icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--accent); }
.linkrow button[hidden] { display: none; }
.linkrow svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
button.print { width: auto; min-height: 44px; padding: 4px 14px; font-size: 14px; display: block; margin: 8px auto 0; }
#toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--fg); color: var(--bg); padding: 8px 16px; border-radius: 999px; font-size: 14px; opacity: 0; pointer-events: none; transition: opacity 0.15s; }
#toast.show { opacity: 1; }
div.card h2 { font-size: 17px; margin: 8px 0; }
div.card form, div.card p { margin: 0; }
.note { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
.covers { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; border: 0; padding: 0; margin: 0 0 8px; min-width: 0; }
.covers legend { grid-column: 1 / -1; padding: 0; margin-bottom: 4px; }
.pick { display: flex; flex-direction: column; align-items: center; gap: 4px; margin: 0; }
.pick input { width: 20px; height: 20px; min-height: 0; margin: 0; padding: 0; }
.pick img, .pick .none { display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; background: var(--line); color: var(--muted); }
.pick:has(input:checked) img, .pick:has(input:checked) .none { outline: 3px solid var(--accent); }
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
<body>
${appBar(event.name)}
<section class="event">
<p class="when">${formatEventDate(event.event_date)} · ${formatExpiry(event.expires_at)}</p>
<a class="pill" href="/e/${event.share_token}">Open event</a>
<a class="outline" id="slideshow" href="/e/${event.share_token}/slideshow">Start slideshow</a>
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
<div id="toast" role="status"></div>
</div>
${review}
${statsCard(await eventStats(env, event.id))}
<div class="card">
<h2>Guest page</h2>
<form method="post" action="/host/events/${event.id}/welcome" class="welcome-form">
<label>Welcome note <textarea name="note" maxlength="${WELCOME_NOTE_MAX}" rows="3">${escapeHtml(event.welcome_note ?? "")}</textarea></label>
<p class="note">Up to ${WELCOME_NOTE_MAX} characters.</p>
${covers ? `<fieldset class="covers"><legend>Cover photo</legend><label class="pick"><span class="none">None</span><input type="radio" name="cover" value=""${event.cover_photo_id ? "" : " checked"}></label>${covers}</fieldset>` : '<p class="note">Upload photos to pick a cover.</p>'}
<button type="submit" class="secondary">Save</button>
</form>
</div>
<div class="card">
<h2>Settings</h2>
<form method="post" action="/host/events/${event.id}/faces" class="faces">
<label class="switch-row"><span>Let guests find photos they're in</span><input type="checkbox" role="switch" name="faces" value="1"${event.faces_enabled ? " checked" : ""}></label>
<p class="note">Photos I'm in. Off by default. Only guests who opt in later will be matched. Nothing is matched until they do.</p>
<noscript><button type="submit" class="secondary">Save</button></noscript>
</form>
<form method="post" action="/host/events/${event.id}/approval" class="approval">
<label class="switch-row"><span>Approve photos before guests see them</span><input type="checkbox" role="switch" name="approval" value="1"${event.approval_required ? " checked" : ""}></label>
<p class="note">Off by default. New uploads wait in To review. Uploaders still see their own.</p>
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
</div>
<div class="card">
<h2>Event</h2>
<p class="note">${formatExpiry(event.expires_at)}</p>
${extend}
<form method="post" action="/host/events/${event.id}/revoke" class="revoke"><button type="submit" class="danger">Revoke link</button></form>
<p class="note">Old link and QR code stop working. Photos stay.</p>
</div>
</section>
<script>
document.querySelector(".revoke").addEventListener("submit", (e) => {
  if (!confirm("Revoke this link? The old link and QR code will stop working for everyone who has them. Photos stay.")) e.preventDefault();
});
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
  return authPage("Sign in", "Sign in", "We'll email you a link to manage your events.", `<form method="post" action="/login">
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
  return authPage("Check your email", "Check your email", "We sent you a sign-in link.", `<p><a href="/login">Use a different email</a></p>`);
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
<body>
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
</style>
</head>
<body>
${appBar("Your events", `<form method="post" action="/logout"><button type="submit" class="secondary">Sign out</button></form>`)}
<p>Signed in as ${escapeHtml(email)}</p>
${events.results.length ? `<div class="events">${events.results.map(eventRow).join("\n")}</div>` : "<p>No events yet</p>"}
<a class="fab" href="/host/new" aria-label="New event"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg></a>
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
