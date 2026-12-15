import { Hono } from "hono";
import { photoRoute } from "./photo-routes";
import { landingPage } from "./pages/landing";
import { DEMO_PATH_PATTERN, demoPage, demoRoute } from "./demo";
import { privacyPage } from "./pages/privacy";
import { termsPage } from "./pages/terms";
import { hostHome, hostRoute, newEventForm } from "./host";
import { createEvent } from "./host-new-event";
import { stripeWebhook } from "./checkout";
import {
  EVENT_MANIFEST_PATH_PATTERN,
  EVENT_PATH_PATTERN,
  GUEST_FACES_PATH_PATTERN,
  UPLOAD_FAILED_PATH_PATTERN,
  reportUploadFailure,
  eventManifest,
  guestEvent,
  setGuestFaces,
} from "./event-page";
import { SLIDESHOW_PATH_PATTERN, slideshowRoute } from "./slideshow";
import { guestId } from "./core/event";
import { findEvent, preloadOpenEvent } from "./core/queries";
import { sessionEmail } from "./core/host-session";
import { loginPage, logout, sendLoginEmail, verifyCode, verifyLogin } from "./auth";
import { CLIENT_SCRIPT_PATH_PATTERN, clientScriptRoute, stylesheetRoute } from "./core/client-scripts";
import { STYLESHEET_PATH_PATTERN } from "./pages/styles";
import { errorPage } from "./pages/not-found";
import { html, installAssetRoute, notFound, withSecurityHeaders } from "./core/html";
import { INVITE_LINK_PATH_PATTERN, INVITE_OPEN_PATH_PATTERN, openInvite, requestInviteLink } from "./invites";
import { accessRoute, inviteGate } from "./core/access";
import { FEATURES } from "./features";
import {
  DIGEST_PATH_PATTERN,
  UNSUBSCRIBE_PATH_PATTERN,
  runDigests,
  runExpiry,
  runHostSummaries,
  runRecaps,
  subscribeDigest,
  unsubscribeDigest,
} from "./expiry";

export { formatEventDate } from "./core/html";
export { eventStats } from "./stats";
export { expirySheet, formatExpiry, runDigests, runExpiry, runHostSummaries, runRecaps } from "./expiry";

const PUBLIC_PATHS = ["/", "/demo", "/privacy", "/terms"];
const ZIP_FILES = FEATURES.flatMap((feature) => feature.zipFiles ?? []);

const ROBOTS_TXT = `User-agent: *
Allow: /$
Allow: /demo$
Allow: /privacy$
Allow: /terms$
Disallow: /
`;

async function legacyFetch(request: Request, rawEnv: Env): Promise<Response> {
  let env = rawEnv;
  const url = new URL(request.url);
  const path = url.pathname;

  const assetResponse = installAssetRoute(request);
  if (assetResponse) return assetResponse;

  const clientScriptMatch = CLIENT_SCRIPT_PATH_PATTERN.exec(path);
  if (clientScriptMatch) return clientScriptRoute(request, clientScriptMatch);

  const stylesheetMatch = STYLESHEET_PATH_PATTERN.exec(path);
  if (stylesheetMatch) return stylesheetRoute(request, stylesheetMatch);

  const demoMatch = DEMO_PATH_PATTERN.exec(path);
  if (demoMatch) return demoRoute(request, env, demoMatch);

  const inviteOpenMatch = INVITE_OPEN_PATH_PATTERN.exec(path);
  if (inviteOpenMatch && request.method === "GET") return openInvite(env, inviteOpenMatch[1]!);

  env = await preloadOpenEvent(rawEnv, request, path);
  const inviteLinkMatch = INVITE_LINK_PATH_PATTERN.exec(path);
  if (inviteLinkMatch && request.method === "POST") return requestInviteLink(request, env, inviteLinkMatch[1]!);
  const notInvited = await inviteGate(request, env, path);
  if (notInvited) return notInvited;

  const eventManifestMatch = EVENT_MANIFEST_PATH_PATTERN.exec(path);
  if (eventManifestMatch && request.method === "GET") return eventManifest(env, eventManifestMatch[1]!);

  const hostResponse = await hostRoute(request, env);
  if (hostResponse) return hostResponse;

  const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(path);
  if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);

  const blocked = await accessRoute(request, env, path);
  if (blocked) return blocked;

  const guestFacesMatch = GUEST_FACES_PATH_PATTERN.exec(path);
  if (guestFacesMatch) return setGuestFaces(request, env, guestFacesMatch[1]!);

  const uploadFailedMatch = UPLOAD_FAILED_PATH_PATTERN.exec(path);
  if (uploadFailedMatch) return reportUploadFailure(request, env, uploadFailedMatch[1]!);

  const digestMatch = DIGEST_PATH_PATTERN.exec(path);
  if (digestMatch) {
    const token = digestMatch[1]!;
    return subscribeDigest(request, env, await findEvent(token, env), guestId(request, token));
  }

  const slideshowMatch = SLIDESHOW_PATH_PATTERN.exec(path);
  if (slideshowMatch) return slideshowRoute(request, env, slideshowMatch);

  const photoResponse = await photoRoute(request, env, url, ZIP_FILES);
  if (photoResponse) return photoResponse;

  const eventMatch = EVENT_PATH_PATTERN.exec(path);
  if (eventMatch) {
    const isNameSubmit = eventMatch[2] !== undefined;
    if (request.method === (isNameSubmit ? "POST" : "GET")) {
      return guestEvent(request, env, eventMatch[1]!, isNameSubmit);
    }
  }

  if (path !== "/") return notFound();

  return html(landingPage((await sessionEmail(request, env)) !== null, url.origin));
}

export const app = new Hono<{ Bindings: Env }>();

// Share tokens, ids and guest names never reach the log.
export function pathPattern(path: string): string {
  const segments = path.split("/");
  return segments
    .map((segment, i) => {
      const followsEventPrefix = i === 2 && (segments[1] === "e" || segments[1] === "i");
      if (followsEventPrefix) return ":token";
      const isId = /^[0-9a-f-]{8,}(\.zip)?$/i.test(segment) || /^\d+$/.test(segment);
      if (isId) return ":id";
      const isRouteWord = /^[a-z0-9]+([.-][a-z0-9]+)*$/.test(segment);
      return isRouteWord || segment === "" ? segment : ":segment";
    })
    .join("/");
}

app.onError((error, c) => {
  const route = `${c.req.method} ${pathPattern(new URL(c.req.url).pathname)}`;
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`500 ${route}: ${message}`);
  return new Response(errorPage(), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
});

app.get("/health", () => Response.json({ status: "ok" }));
app.get("/robots.txt", () => new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } }));
app.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = PUBLIC_PATHS.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
});
app.get("/login", (c) => loginPage(c.req.raw));
app.get("/demo", (c) => demoPage(c.req.raw, c.env));
app.get("/privacy", () => privacyPage());
app.get("/terms", () => termsPage());
app.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
app.get("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
app.post("/login/code", (c) => verifyCode(c.req.raw, c.env));
app.get("/host", (c) => hostHome(c.req.raw, c.env));
app.get("/host/new", (c) => newEventForm(c.req.raw, c.env));
app.post("/host", (c) => createEvent(c.req.raw, c.env));
app.post("/logout", (c) => logout(c.req.raw, c.env));
app.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));
for (const feature of FEATURES) app.route(feature.basePath, feature.routes);
app.all("*", (c) => legacyFetch(c.req.raw, c.env));

async function runFeatureJobs(env: Env): Promise<void> {
  for (const feature of FEATURES) {
    if (feature.scheduled) await feature.scheduled(env);
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExpiry(env).then(() => runDigests(env)).then(() => runRecaps(env)).then(() => runHostSummaries(env)).then(() => runFeatureJobs(env)));
  },
  async fetch(request, env, ctx) {
    return await withSecurityHeaders(await app.fetch(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;
