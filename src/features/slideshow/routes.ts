import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { eventGate, paidOnly } from "../../core/access";
import { guestId } from "../../core/event";
import { startStage, startWords } from "../../core/event-start";
import { keepOutOfCache, notFound } from "../../core/html";
import { originFor } from "../../core/site";
import { guestIcon, guestTitle } from "../../core/layout";
import { themeFileUrl } from "../../core/theme";
import type { OpenEvent } from "../../core/queries";
import { isRevealed, parseReveal, seesEveryone } from "../../core/reveal";
import { revealWaitingPage, type ScreenLook } from "../reveal";
import type { EarlyStart } from "../../core/early-reads";
import { albums, feed } from "./queries";
import { screenThemeCss, slideshowDocument } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/slideshow", eventGate(), paidOnly(notFound), (c) => showScreen(c.env, c.var.event));
routes.get("/slideshow/photos", eventGate(), (c) => slideshowPhotos(c.req.raw, c.env, c.var.event));

export const earlyStarts: EarlyStart[] = [
  { path: "/slideshow", start: (_request, env, event) => albums.start(env, event.id) },
  {
    path: "/slideshow/photos",
    start: (request, env, event) => feed.start(env, event.id, { guestId: guestId(request, event.share_token), seesEveryone: isRevealed(parseReveal(event)) }, photoAfter(request)),
  },
];

function photoAfter(request: Request): string {
  return new URL(request.url).searchParams.get("after") ?? "";
}

// Also the guest page's "new photos" check, so it follows the same reveal rule as the grid.
async function slideshowPhotos(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const reveal = parseReveal(event);
  const viewer = { guestId: guestId(request, event.share_token), seesEveryone: await seesEveryone(request, env, event) };
  // `?after=<photo id>` lists only photos newer than that one; an unknown id gets the full list, and `after` comes back empty.
  const afterId = photoAfter(request);
  const { anchor, photos } = await feed.load(env, event.id, viewer, afterId);
  const stage = startStage(event);
  // `reveal` is the event's setting, not the viewer's: the venue screen keeps the surprise even when a host is signed in.
  const body = { after: anchor ? afterId : "", ids: photos.map((r) => r.id), starred: photos.filter((r) => r.starred_at !== null).map((r) => r.id),photos: photos.map((r) => ({ id: r.id, name: r.guest_name, album: r.album_id === null ? "" : String(r.album_id), at: r.created_at, ...(r.taken_at !== null ? { taken: r.taken_at } : {}),...(r.width && r.height ? { w: r.width, h: r.height } : {}) })), reveal, revealed: isRevealed(reveal), ...(stage === "started" ? {} : { beforeStart: stage }) };
  const text = JSON.stringify(body);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const etag = `"${[...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}"`;
  const headers = { "cache-control": "no-cache", etag, vary: "cookie" };
  const sentTags = (request.headers.get("if-none-match") ?? "").split(",").map((t) => t.trim());
  if (sentTags.includes(etag)) return new Response(null, { status: 304, headers });
  return new Response(text, { headers: { ...headers, "content-type": "application/json" } });
}

// The screen is dark, so a company event takes its theme's dark brand colour.
function screenLook(event: OpenEvent): ScreenLook {
  const siteTheme = event.site_theme;
  if (siteTheme) {
    const { siteId, theme } = siteTheme;
    return { title: guestTitle(event, siteTheme), fill: theme.colours.dark.brand, icon: guestIcon(siteTheme), css: screenThemeCss(theme, siteId) };
  }
  return { title: event.name, fill: null, icon: null, css: "" };
}

function companyLogoUrl(event: OpenEvent): string | null {
  const logo = event.site_theme?.theme.logo;
  return logo ? themeFileUrl(event.share_token, logo) : null;
}

async function showScreen(env: Env, event: OpenEvent): Promise<Response> {
  const page = await slideshowPage(env, event);
  keepOutOfCache(page);
  return page;
}

async function slideshowPage(env: Env, event: OpenEvent): Promise<Response> {
  const base = `/e/${event.share_token}`;
  const hint = event.just_me === 1 ? "Scan to see the photos" : "Scan to add your photos";
  const reveal = parseReveal(event);
  const look = screenLook(event);
  if (!isRevealed(reveal)) return revealWaitingPage(event, reveal, hint, look);
  const names = await albums.load(env, event.id);
  const stage = startStage(event);
  const beforeStart = stage === "started" ? null : { stage, words: startWords(event) };
  return slideshowDocument({ name: event.name, ...look, base, joinUrl: `${originFor(event)}/e/${event.share_token}`, hint, samplePhotoIds: null, albums: names, logoSrc: companyLogoUrl(event), beforeStart });
}
