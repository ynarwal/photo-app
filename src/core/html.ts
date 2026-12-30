import qrcode from "qrcode-generator";
import { raw as honoRaw } from "hono/html";
import { ALBERT_FONT_PATH, ALUMNI_FONT_PATH } from "../fonts";
import { clientScriptUrl } from "./client-scripts";
import { hostOnlyPage, messagePage, notFoundPage, type CompanyLook } from "../pages/not-found";

import type { EventRow } from "./event";
import { escapeHtml, safeHtml, type SafeHtml } from "./safe-html";

export { APP_NAME, escapeHtml, homeLink, ICON_LINKS, iconLinks, safeHtml, VIEWPORT_META, wordmark, type SafeHtml } from "./safe-html";

// The app's only way to put markup into a page unescaped.
export function raw(markup: SafeHtml) {
  return honoRaw(markup);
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

export const PAGE_TRANSITION = safeHtml`<style>@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }</style>`;
export const HOST_PAGE_TRANSITION = safeHtml`${PAGE_TRANSITION}<script src="${escapeHtml(clientScriptUrl("page-fade"))}"></script>`;

// The text is drawn as the code's squares, never written out.
export function qrSvg(text: string): SafeHtml {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true }) as SafeHtml;
}

export const APP_SHORT_NAME = "everyone";
export const THEME_DARK = "#0f0f0f";
const THEME_LIGHT = "#f8f8f8";

export const OFFLINE_PATH = "/offline";
export const WORKER_PATH = "/sw.js";

export type ModeColours = { light: string; dark: string };

const APP_BAR_COLOURS: ModeColours = { light: THEME_LIGHT, dark: THEME_DARK };

// `barColour` is the host pages' one colour, or a company theme's colour for each mode. Null keeps the app's own.
export function installHead(manifestHref: string, barColour: string | ModeColours | null = null): SafeHtml {
  const { light, dark } = typeof barColour === "string" || barColour === null ? APP_BAR_COLOURS : barColour;
  const themes =
    typeof barColour === "string"
      ? safeHtml`<meta name="theme-color" content="${escapeHtml(barColour)}">`
      : safeHtml`<meta name="theme-color" content="${escapeHtml(light)}" media="(prefers-color-scheme: light)"><meta name="theme-color" content="${escapeHtml(dark)}" media="(prefers-color-scheme: dark)">`;
  return safeHtml`${themes}<script type="module" src="${escapeHtml(clientScriptUrl("offline"))}"></script><script type="module" src="${escapeHtml(clientScriptUrl("sheet-keyboard"))}"></script><link rel="manifest" href="${escapeHtml(manifestHref)}">`;
}

export const ALBERT_FONT_PRELOAD = safeHtml`<link rel="preload" href="${escapeHtml(ALBERT_FONT_PATH)}" as="font" type="font/woff2" crossorigin>`;
export const ALUMNI_FONT_PRELOAD = safeHtml`<link rel="preload" href="${escapeHtml(ALUMNI_FONT_PATH)}" as="font" type="font/woff2" crossorigin>`;

// A company's page in a link preview: its app's name, and its own image's path on its address, or null for no image.
export type CompanyPreview = { appName: string; origin: string; image: string | null };

// Link-preview tags. The image is a static app image, never an event photo. A company's page names its app and shows
// its own image, or none, so the preview never shows ours.
export function previewTags(title: string, description: string, company: CompanyPreview | null = null): SafeHtml {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const text = safeHtml`<meta property="og:title" content="${t}"><meta property="og:description" content="${d}">`;
  const twitterText = safeHtml`<meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}">`;
  const imagePath = company ? company.image : "/preview.png";
  const siteName = company ? safeHtml`<meta property="og:site_name" content="${escapeHtml(company.appName)}">` : safeHtml``;
  if (imagePath === null) return safeHtml`<meta property="og:type" content="website">${siteName}${text}<meta name="twitter:card" content="summary">${twitterText}`;
  const image = escapeHtml(`${company?.origin ?? SHARE_ORIGIN}${imagePath}`);
  return safeHtml`<meta property="og:type" content="website">${siteName}${text}<meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">${twitterText}<meta name="twitter:image" content="${image}">`;
}

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

// Only `no-store` makes every browser ask again on Back. A host's pages use it, or Back would show a link that has been revoked.
export function keepOutOfCache(page: Response): void {
  page.headers.set("cache-control", "no-store");
}

// Cloudflare's guess at the visitor's country, such as "GB". Requests made in tests or by other Workers may have none.
export function requestCountry(request: Request): string | undefined {
  const cf = request.cf;
  if (cf === undefined || !("country" in cf)) return undefined;
  return typeof cf.country === "string" ? cf.country : undefined;
}

// Cloudflare's guess at the visitor's IANA time zone, such as "Europe/London", or null when it has none this runtime knows.
export function requestTimeZone(request: Request): string | null {
  const cf = request.cf;
  if (cf === undefined || !("timezone" in cf) || typeof cf.timezone !== "string" || cf.timezone === "") return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: cf.timezone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

const HTML_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(self), microphone=(self)",
  "strict-transport-security": "max-age=31536000",
};

// No scheme, so it takes the page's: https on the live site.
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";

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
export async function contentSecurityPolicy(page: string, anyTrustedScript = false, connectOrigin = ""): Promise<string> {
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
    `connect-src 'self' blob: ${connectOrigin}`.trim(),
    "object-src 'none'",
    "base-uri 'none'",
    // Upgrading posts to our own site, which redirects to Stripe's Checkout; browsers check form-action on that redirect too.
    `form-action 'self' ${STRIPE_CHECKOUT_HOST}`,
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function withSecurityHeaders(response: Response): Promise<Response> {
  const isHtml = response.headers.get("content-type")?.startsWith("text/html") ?? false;
  if (!isHtml) {
    if (response.headers.get("x-content-type-options") === "nosniff") return response;
    const marked = new Response(response.body, response);
    marked.headers.set("x-content-type-options", "nosniff");
    return marked;
  }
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

export const SHARE_ORIGIN = SITE_ORIGIN;
export const CONTACT_ADDRESS = EMAIL_FROM;

export function notFound(): Response {
  return new Response(notFoundPage(), { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function hostOnly(): Response {
  return new Response(hostOnlyPage(), { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function errorPage(company: CompanyLook | null = null): string {
  const reload = `<button class="home" type="button" onclick="${trusted("location.reload()")}">Reload</button>`;
  const tellUs = company ? "" : ` If it keeps happening, tell us at <a href="mailto:${CONTACT_ADDRESS}">${CONTACT_ADDRESS}</a>.`;
  return messagePage("Something went wrong", "Something went wrong", `Try again in a moment.${tellUs}`, reload, company);
}

export function badRequest(message: string, status = 400): Response {
  return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

const COUNT_FORMAT = new Intl.NumberFormat("en");

export function formatCount(n: number): string {
  return COUNT_FORMAT.format(n);
}

export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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

const RANGE_DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" });
const RANGE_MONTH_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const RANGE_YEAR_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "12 to 14 Mar", "30 Oct to 1 Nov 2027" or "30 Dec 2026 to 2 Jan 2027". An event on one day reads as formatEventDate.
export function formatEventDates({ event_date, end_date }: Pick<EventRow, "event_date" | "end_date">, now = Date.now()): string {
  if (end_date === null) return formatEventDate(event_date, now);
  const first = new Date(`${event_date}T00:00:00Z`);
  const last = new Date(`${end_date}T00:00:00Z`);
  const isInOneYear = first.getUTCFullYear() === last.getUTCFullYear();
  const isInOneMonth = isInOneYear && first.getUTCMonth() === last.getUTCMonth();
  const isThisYear = isInOneYear && last.getUTCFullYear() === new Date(now).getUTCFullYear();
  const lastFormat = isThisYear ? RANGE_MONTH_FORMAT : RANGE_YEAR_FORMAT;
  const firstFormat = isInOneMonth ? RANGE_DAY_FORMAT : isInOneYear ? RANGE_MONTH_FORMAT : RANGE_YEAR_FORMAT;
  return `${firstFormat.format(first)} to ${lastFormat.format(last)}`;
}

export const HOST_MANIFEST_PATH = "/manifest.webmanifest";

type ManifestFields = { name: string; shortName: string; startUrl: string; scope: string; themeColour?: string; backgroundColour?: string; companyIcon?: string | null };

const OUR_ICONS = [
  { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
  { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

// A company's icon isn't drawn to survive a phone's mask, so it is listed for plain use only.
export function manifestResponse({ name, shortName, startUrl, scope, themeColour = THEME_DARK, backgroundColour = THEME_DARK, companyIcon = null }: ManifestFields): Response {
  const manifest = {
    name,
    short_name: shortName,
    display: "standalone",
    start_url: startUrl,
    scope,
    theme_color: themeColour,
    background_color: backgroundColour,
    icons: companyIcon ? [{ src: companyIcon, sizes: "512x512", type: "image/png" }] : OUR_ICONS,
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json" } });
}
