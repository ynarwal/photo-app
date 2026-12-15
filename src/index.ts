import { Hono } from "hono";
import { landingPage } from "./pages/landing";
import { DEMO_PATH_PATTERN, demoPage, demoRoute } from "./demo";
import { privacyPage } from "./pages/privacy";
import { termsPage } from "./pages/terms";
import { hostRoute } from "./host";
import { stripeWebhook } from "./checkout";
import { guestId } from "./core/event";
import { findEvent, preloadOpenEvent } from "./core/queries";
import { sessionEmail } from "./core/host-session";
import { clientScriptUrl } from "./core/client-scripts";
import { CLIENT_SCRIPTS } from "./core/client-scripts.generated";
import { STYLESHEET_CSS, STYLESHEET_URL } from "./pages/styles";
import { OFFLINE_PAGE } from "./pages/not-found";
import { WRAPPER_FONT_BASE64, WRAPPER_FONT_PATH } from "./fonts";
import { ICON_180_BASE64, ICON_512_BASE64, PREVIEW_PNG_BASE64 } from "./icons";
import {
  APP_NAME,
  HOST_MANIFEST_PATH,
  OFFLINE_PATH,
  WORKER_PATH,
  WORKER_SCRIPT,
  errorPage,
  html,
  manifestResponse,
  notFound,
  withSecurityHeaders,
} from "./core/html";
import { INVITE_LINK_PATH_PATTERN, INVITE_OPEN_PATH_PATTERN, openInvite, requestInviteLink } from "./invites";
import { accessRoute, inviteGate } from "./core/access";
import { FEATURES } from "./features";
import type { AppEnv } from "./core/feature";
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
export { expirySheet, formatExpiry, runDigests, runExpiry, runHostSummaries, runRecaps } from "./expiry";

const PUBLIC_PATHS = ["/", "/demo", "/privacy", "/terms"];
const ZIP_FILES = FEATURES.flatMap((feature) => feature.zipFiles ?? []);
const HOST_EVENT_PAGE_PARTS = FEATURES.flatMap((feature) => feature.hostEventPage ?? []);

const ROBOTS_TXT = `User-agent: *
Allow: /$
Allow: /demo$
Allow: /privacy$
Allow: /terms$
Disallow: /
`;

const CLIENT_SCRIPT_ROUTE = "/assets/:file{[a-z-]+\\.[0-9a-f]+\\.js}";
const STYLESHEET_ROUTE = "/assets/:file{styles\\.[0-9a-f]+\\.css}";
const IMMUTABLE = "public, max-age=31536000, immutable";
const ICON_CACHE = "public, max-age=86400";
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

const INSTALL_FILES: Record<string, () => Response> = {
  [HOST_MANIFEST_PATH]: () => manifestResponse(APP_NAME, "/host", "/"),
  [WORKER_PATH]: () => new Response(WORKER_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } }),
  [OFFLINE_PATH]: () => new Response(OFFLINE_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } }),
  [WRAPPER_FONT_PATH]: () => new Response(base64Bytes(WRAPPER_FONT_BASE64), { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  "/icon.svg": () => new Response(ICON_SVG, { headers: { "content-type": "image/svg+xml", "cache-control": ICON_CACHE } }),
  "/icon-180.png": () => new Response(base64Bytes(ICON_180_BASE64), { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/icon-512.png": () => new Response(base64Bytes(ICON_512_BASE64), { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/preview.png": () => new Response(base64Bytes(PREVIEW_PNG_BASE64), { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
};

const ASSET_FILES: Record<string, () => Response> = {
  [STYLESHEET_URL]: () => new Response(STYLESHEET_CSS, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": IMMUTABLE } }),
};
for (const [name, script] of Object.entries(CLIENT_SCRIPTS)) {
  ASSET_FILES[clientScriptUrl(name)] = () => new Response(script.code, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": IMMUTABLE } });
}

// By the path as sent: Hono also routes HEAD and percent-decoded paths here, which never got a file before.
function staticFile(request: Request, files: Record<string, () => Response>): Response {
  const respond = files[new URL(request.url).pathname];
  if (!respond || request.method !== "GET") return notFound();
  return respond();
}

async function legacyFetch(request: Request, rawEnv: Env): Promise<Response | null> {
  let env = rawEnv;
  const url = new URL(request.url);
  const path = url.pathname;

  const demoMatch = DEMO_PATH_PATTERN.exec(path);
  if (demoMatch) return demoRoute(request, env, demoMatch);

  const inviteOpenMatch = INVITE_OPEN_PATH_PATTERN.exec(path);
  if (inviteOpenMatch && request.method === "GET") return openInvite(env, inviteOpenMatch[1]!);

  env = await preloadOpenEvent(rawEnv, request, path);
  const inviteLinkMatch = INVITE_LINK_PATH_PATTERN.exec(path);
  if (inviteLinkMatch && request.method === "POST") return requestInviteLink(request, env, inviteLinkMatch[1]!);
  const notInvited = await inviteGate(request, env, path);
  if (notInvited) return notInvited;

  const hostResponse = await hostRoute(request, env, HOST_EVENT_PAGE_PARTS);
  if (hostResponse) return hostResponse;

  const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(path);
  if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);

  const blocked = await accessRoute(request, env, path);
  if (blocked) return blocked;

  const digestMatch = DIGEST_PATH_PATTERN.exec(path);
  if (digestMatch) {
    const token = digestMatch[1]!;
    return subscribeDigest(request, env, await findEvent(token, env), guestId(request, token));
  }

  return null;
}

export const app = new Hono<AppEnv>();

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
app.notFound(() => notFound());

app.use(async (c, next) => {
  c.set("zipFiles", ZIP_FILES);
  c.set("hostEventPageParts", HOST_EVENT_PAGE_PARTS);
  await next();
});

for (const path of Object.keys(INSTALL_FILES)) app.get(path, (c) => staticFile(c.req.raw, INSTALL_FILES));
app.get(CLIENT_SCRIPT_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get(STYLESHEET_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get("/health", () => Response.json({ status: "ok" }));
app.get("/robots.txt", () => new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } }));
app.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = PUBLIC_PATHS.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
});
app.get("/demo", (c) => demoPage(c.req.raw, c.env));
app.get("/privacy", () => privacyPage());
app.get("/terms", () => termsPage());
app.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));
app.all("/", async (c) => html(landingPage((await sessionEmail(c.req.raw, c.env)) !== null, new URL(c.req.url).origin)));
for (const feature of FEATURES) {
  if (feature.routes) app.route(feature.basePath, feature.routes);
}
app.all("*", async (c) => (await legacyFetch(c.req.raw, c.env)) ?? c.notFound());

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
