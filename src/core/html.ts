import qrcode from "qrcode-generator";
import { raw as honoRaw } from "hono/html";
import { WRAPPER_FONT_BASE64 } from "../fonts";
import { ICON_180_BASE64, ICON_512_BASE64, PREVIEW_PNG_BASE64 } from "../icons";
import { clientScriptUrl } from "./client-scripts";
import { NOT_FOUND_PAGE, OFFLINE_PAGE } from "../pages/not-found";

declare const SAFE_HTML: unique symbol;
// Markup the app wrote itself, with any event or guest text escaped. Only this reaches `raw`.
export type SafeHtml = string & { readonly [SAFE_HTML]: true };

// The app's only way to put markup into a page unescaped.
export function raw(markup: SafeHtml) {
  return honoRaw(markup);
}

// The literal parts are the app's own markup. Each value must be SafeHtml already, so text goes through escapeHtml first.
export function safeHtml(strings: TemplateStringsArray, ...values: SafeHtml[]): SafeHtml {
  let markup = strings[0] ?? "";
  values.forEach((value, i) => {
    markup += value + (strings[i + 1] ?? "");
  });
  return markup as SafeHtml;
}

export function escapeHtml(text: string): SafeHtml {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) as SafeHtml;
}

// Inside <style> only "</style" ends the element, so "</" is written as the CSS escape "<\/".
export function styleText(css: string): SafeHtml {
  return css.replaceAll("</", "<\\/") as SafeHtml;
}

type HonoHtml = ReturnType<typeof honoRaw>;

// Hono has already escaped every value inside a rendered component.
export async function componentHtml(node: HonoHtml | Promise<HonoHtml>): Promise<SafeHtml> {
  return String(await node) as SafeHtml;
}

export const DOCTYPE = safeHtml`<!DOCTYPE html>`;

// The text is drawn as the code's squares, never written out.
export function qrSvg(text: string): SafeHtml {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true }) as SafeHtml;
}

export const APP_NAME = "Photos";
export const THEME_DARK = "#111214";
const THEME_LIGHT = "#f4f5f7";

export const OFFLINE_PATH = "/offline";
export const WORKER_PATH = "/sw.js";

// Caches only the offline page, so the worker never stores event data.
export const WORKER_SCRIPT = `const CACHE = "offline-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add("${OFFLINE_PATH}")));
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("${OFFLINE_PATH}")));
});
`;

// `wrapperColour` is an event's own colour (null for cobalt, which keeps the app's theme).
export function installHead(manifestHref: string, wrapperColour: string | null = null): SafeHtml {
  const themes = wrapperColour
    ? safeHtml`<meta name="theme-color" content="${escapeHtml(wrapperColour)}">`
    : safeHtml`<meta name="theme-color" content="${escapeHtml(THEME_LIGHT)}" media="(prefers-color-scheme: light)"><meta name="theme-color" content="${escapeHtml(THEME_DARK)}" media="(prefers-color-scheme: dark)">`;
  return safeHtml`${themes}<script type="module" src="${escapeHtml(clientScriptUrl("offline"))}"></script><link rel="manifest" href="${escapeHtml(manifestHref)}"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png">`;
}

// Link-preview tags. The image is always the static app image, never an event photo.
export function previewTags(title: string, description: string): SafeHtml {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const image = escapeHtml(`${SHARE_ORIGIN}/preview.png`);
  return safeHtml`<meta property="og:type" content="website"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${image}">`;
}

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

const HTML_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(self), microphone=(self)",
};

// Inline code the app wrote itself. Only these snippets get a hash, so injected markup stays blocked.
const TRUSTED_CODE = new Set<string>();

export function trusted(code: string): string {
  TRUSTED_CODE.add(code);
  return code;
}

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;
const INLINE_HANDLER = /\son[a-z]+="([^"]*)"/g;

function unescapeAttribute(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function hashSources(texts: string[]): Promise<string> {
  const sources = [...new Set(texts)].map(async (text) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
  });
  return (await Promise.all(sources)).join(" ");
}

// Inline scripts and handlers run only if the app registered them with `trusted`. Styles stay open.
// With `anyTrustedScript`, every registered script is allowed too, for a page whose body is not written yet.
export async function contentSecurityPolicy(page: string, anyTrustedScript = false): Promise<string> {
  const onPageScripts = [...page.matchAll(INLINE_SCRIPT)].map((m) => m[1] ?? "").filter((code) => TRUSTED_CODE.has(code));
  const scripts = anyTrustedScript ? [...onPageScripts, ...TRUSTED_CODE] : onPageScripts;
  const onPage = [...page.matchAll(INLINE_HANDLER)].map((m) => unescapeAttribute(m[1] ?? "")).filter((code) => TRUSTED_CODE.has(code));
  // Photo tiles are added after load, so allow every registered handler, not only those on the page.
  const handlers = [...new Set([...onPage, ...TRUSTED_CODE])];
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${await hashSources(scripts)}`.trim(),
    `script-src-attr 'unsafe-hashes' ${await hashSources(handlers)}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    // The HEIC decoder reads its own blob: URLs with fetch.
    "connect-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function withSecurityHeaders(response: Response): Promise<Response> {
  const isHtml = response.headers.get("content-type")?.startsWith("text/html") ?? false;
  if (!isHtml) return response;
  // A streamed page carries its policy already; reading its body here would hold back the head.
  const hasPolicy = response.headers.has("content-security-policy");
  if (hasPolicy) {
    const streamed = new Response(response.body, response);
    for (const [name, value] of Object.entries(HTML_SECURITY_HEADERS)) streamed.headers.set(name, value);
    return streamed;
  }
  const page = await response.text();
  const secured = new Response(page, response);
  for (const [name, value] of Object.entries(HTML_SECURITY_HEADERS)) secured.headers.set(name, value);
  secured.headers.set("content-security-policy", await contentSecurityPolicy(page));
  return secured;
}

export const SHARE_ORIGIN = "https://photos.ynarwal.com";

export function notFound(): Response {
  return new Response(NOT_FOUND_PAGE, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function badRequest(message: string, status = 400): Response {
  return new Response(message, { status, headers: { "content-type": "text/plain" } });
}

const COUNT_FORMAT = new Intl.NumberFormat("en");

export function formatCount(n: number): string {
  return COUNT_FORMAT.format(n);
}

export function photoCount(n: number): string {
  return `${formatCount(n)} ${n === 1 ? "photo" : "photos"}`;
}

// "Last photo 4 min ago", for the host's header.
export function lastPhotoLine(at: number, now = Date.now()): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "Last photo just now";
  if (minutes < 60) return `Last photo ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last photo ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `Last photo ${days} ${days === 1 ? "day" : "days"} ago`;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_YEAR_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "Wed 9 Dec", or "Sat 14 Feb 2027" when the year is not the current one.
export function formatEventDate(isoDate: string, now = Date.now()): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const format = date.getUTCFullYear() === new Date(now).getUTCFullYear() ? DAY_FORMAT : DAY_YEAR_FORMAT;
  return format.format(date).replace(",", "");
}

const DAY_MS = 24 * 60 * 60 * 1000;

// "today", "tomorrow" or "in 12 days"; null once the event day has passed.
export function untilEvent(isoDate: string, now = Date.now()): string | null {
  const eventDay = Date.parse(`${isoDate}T00:00:00Z`);
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const days = Math.round((eventDay - today) / DAY_MS);
  if (days < 0) return null;
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

export const HOST_MANIFEST_PATH = "/manifest.webmanifest";
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
const ICON_PATHS: Record<string, { type: string; body: () => BodyInit }> = {
  "/icon.svg": { type: "image/svg+xml", body: () => ICON_SVG },
  "/icon-180.png": { type: "image/png", body: () => base64Bytes(ICON_180_BASE64) },
  "/icon-512.png": { type: "image/png", body: () => base64Bytes(ICON_512_BASE64) },
  "/preview.png": { type: "image/png", body: () => base64Bytes(PREVIEW_PNG_BASE64) },
};

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

export function manifestResponse(name: string, startUrl: string, scope: string, wrapperColour: string | null = null): Response {
  const manifest = {
    name,
    short_name: name,
    display: "standalone",
    start_url: startUrl,
    scope,
    theme_color: wrapperColour ?? THEME_DARK,
    background_color: THEME_DARK,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json" } });
}

// Icons and the host's install manifest; null for any other path.
export function installAssetRoute(request: Request): Response | null {
  if (request.method !== "GET") return null;
  const path = new URL(request.url).pathname;
  const route = `GET ${path}`;
  if (route === `GET ${HOST_MANIFEST_PATH}`) return manifestResponse(APP_NAME, "/host", "/");
  if (route === `GET ${WORKER_PATH}`) {
    return new Response(WORKER_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } });
  }
  if (route === `GET ${OFFLINE_PATH}`) {
    return new Response(OFFLINE_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  }
  if (route === "GET /fonts/wrapper-800.woff2") {
    return new Response(base64Bytes(WRAPPER_FONT_BASE64), { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" } });
  }
  const icon = ICON_PATHS[path];
  if (!icon) return null;
  return new Response(icon.body(), { headers: { "content-type": icon.type, "cache-control": "public, max-age=86400" } });
}
