import { Hono } from "hono";
import { landingPage, type LandingShown } from "./pages/landing";
import { organisersPage } from "./pages/organisers";
import { pricingPage } from "./pages/pricing";
import { privacyPage } from "./pages/privacy";
import { termsPage } from "./pages/terms";
import { ICON_SVG } from "./app-icon";
import { sessionEmail, sessionRenewal } from "./core/host-session";
import { clientScriptUrl } from "./core/client-scripts";
import { CLIENT_SCRIPTS } from "./core/client-scripts.generated";
import { HOST_LAYOUT_CSS } from "./core/host-layout";
import { SHARED_CSS } from "./pages/styles";
import { MARKETING_CSS, MARKETING_STYLESHEET_URL, setStylesheet } from "./pages/stylesheet";
import { offlinePage } from "./pages/not-found";
import { offlineWorkerScript } from "./pages/offline-worker";
import {
  ALBERT_FONT_PATH,
  ALUMNI_FONT_PATH,
  GEIST_FONT_PATH,
  GEIST_MONO_FONT_PATH,
  JETBRAINS_MONO_FONT_PATH,
  WRAPPER_FONT_PATH,
} from "./fonts";
import wrapperFont from "../public/fonts/wrapper-800.woff2";
import geistFont from "../public/fonts/geist-variable.woff2";
import geistMonoFont from "../public/fonts/geist-mono-500.woff2";
import alumniFont from "../public/fonts/alumni-sans-variable.woff2";
import albertFont from "../public/fonts/albert-sans-variable.woff2";
import jetbrainsMonoFont from "../public/fonts/jetbrains-mono-500.woff2";
import icon180 from "../images/icon-180.png";
import icon512 from "../images/icon-512.png";
import previewImage from "../images/preview.png";
import {
  APP_NAME,
  APP_SHORT_NAME,
  HOST_MANIFEST_PATH,
  OFFLINE_PATH,
  WORKER_PATH,
  errorPage,
  html,
  manifestResponse,
  notFound,
  requestCountry,
  withSecurityHeaders,
} from "./core/html";
import { httpsAddressFor } from "./core/https";
import { siteAddressFor } from "./core/redirect-domain";
import { companyFor, companyLook, errorLook, siteGate } from "./core/site";
import { passwordForm, refusedOrNotFound } from "./core/access";
import { KIND_PATHS, SAMPLE_KINDS } from "./features/demo";
import { startPageReads } from "./features/event-page";
import { currencyFor } from "./features/plans";
import { isPhotoLocationOn } from "./features/photo-map";
import { FEATURES } from "./features";
import type { AppEnv, Emit } from "./core/feature";
import { nightlyFinishedAt, recordNightlyFinished } from "./features/expiry";

export { formatEventDate, formatEventDates } from "./core/html";
export { expirySheet, formatExpiry, runDigests, runExpiry, runHostSummaries, runRecaps } from "./features/expiry";

const PUBLIC_PATHS = ["/", "/demo", "/privacy", "/terms", ...Object.values(KIND_PATHS), "/pricing", "/gift", "/organisers", "/feedback"];
const CRAWLABLE_FILES = ["/assets/", "/fonts/", "/icon.svg$", "/icon-180.png$", "/preview.png$"];
const ZIP_FILES = FEATURES.flatMap((feature) => feature.zipFiles ?? []);
const HOST_EVENT_PAGE_PARTS = FEATURES.flatMap((feature) => feature.hostEventPage ?? []);
const EVENT_PAGE_PARTS = FEATURES.flatMap((feature) => feature.eventPage ?? []);
const EARLY_STARTS = [startPageReads(EVENT_PAGE_PARTS), ...FEATURES.flatMap((feature) => feature.earlyStarts ?? [])];
const ASSISTANT_CARDS = FEATURES.flatMap((feature) => feature.assistantCards ?? []);
const REACTIONS = FEATURES.flatMap((feature) => feature.on ?? []);
const STYLESHEET_CSS = SHARED_CSS + HOST_LAYOUT_CSS + FEATURES.map((feature) => feature.css ?? "").join("");
const STYLESHEET_URL = setStylesheet(STYLESHEET_CSS);

// workerd rejects a named export of the main module that isn't a function or handler, so the stylesheet is exported as a function.
export function servedStylesheet(): { url: string; css: string } {
  return { url: STYLESHEET_URL, css: STYLESHEET_CSS };
}

const CRAWLABLE = [...PUBLIC_PATHS.map((path) => `${path}$`), ...CRAWLABLE_FILES];
const ROBOTS_TXT = `User-agent: *\n${CRAWLABLE.map((path) => `Allow: ${path}\n`).join("")}Disallow: /\n`;
// Crawlers that robots.txt keeps out never read a page's meta tag, so event and host responses say noindex in a header too.
const PRIVATE_PATH = /^\/(e|i|download)\/|^\/(host|admin|login|logout)(\/|$)/;

function withNoindex(request: Request, response: Response): Response {
  const isPrivate = PRIVATE_PATH.test(new URL(request.url).pathname);
  if (!isPrivate || response.headers.has("x-robots-tag")) return response;
  const marked = new Response(response.body, response);
  marked.headers.set("x-robots-tag", "noindex");
  return marked;
}

const CLIENT_SCRIPT_ROUTE = "/assets/:file{[a-z-]+\\.[0-9a-f]+\\.js}";
const STYLESHEET_ROUTE = "/assets/:file{styles\\.[0-9a-f]+\\.css}";
const MARKETING_STYLESHEET_ROUTE = "/assets/:file{marketing\\.[0-9a-f]+\\.css}";
const IMMUTABLE = "public, max-age=31536000, immutable";
const ICON_CACHE = "public, max-age=86400";

const INSTALL_FILES: Record<string, () => Response> = {
  [HOST_MANIFEST_PATH]: () => manifestResponse({ name: APP_NAME, shortName: APP_SHORT_NAME, startUrl: "/host", scope: "/" }),
  [WRAPPER_FONT_PATH]: () => new Response(wrapperFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [GEIST_FONT_PATH]: () => new Response(geistFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [GEIST_MONO_FONT_PATH]: () => new Response(geistMonoFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [ALUMNI_FONT_PATH]: () => new Response(alumniFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [ALBERT_FONT_PATH]: () => new Response(albertFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [JETBRAINS_MONO_FONT_PATH]: () => new Response(jetbrainsMonoFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  "/icon.svg": () => new Response(ICON_SVG, { headers: { "content-type": "image/svg+xml", "cache-control": ICON_CACHE } }),
  "/icon-180.png": () => new Response(icon180, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/icon-512.png": () => new Response(icon512, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/preview.png": () => new Response(previewImage, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
};

// A company's address keeps its own offline page, with its app's name and theme in place of ours.
const OFFLINE_FILES: Record<string, (page: string) => Response> = {
  [WORKER_PATH]: (page) => new Response(offlineWorkerScript(page), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } }),
  [OFFLINE_PATH]: (page) => new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } }),
};

const cssFile = (css: string) => new Response(css, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": IMMUTABLE } });
const ASSET_FILES: Record<string, () => Response> = {
  [STYLESHEET_URL]: () => cssFile(STYLESHEET_CSS),
  [MARKETING_STYLESHEET_URL]: () => cssFile(MARKETING_CSS),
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

app.onError(async (error, c) => {
  const route = `${c.req.method} ${pathPattern(new URL(c.req.url).pathname)}`;
  const message = error instanceof Error ? error.message : "unknown error";
  const stack = error instanceof Error ? (error.stack ?? "no stack") : "no stack";
  console.error(`500 ${route}: ${message}\n${stack}`);
  return new Response(errorPage(await errorLook(c.req.raw, c.env)), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
});
app.notFound(() => notFound());

app.use(async (c, next) => {
  const httpsAddress = httpsAddressFor(c.req.raw);
  if (httpsAddress) return c.redirect(httpsAddress, 301);
  return next();
});

app.use(async (c, next) => {
  const siteAddress = siteAddressFor(c.req.raw);
  if (siteAddress) return new Response(null, { status: 301, headers: { location: siteAddress, "cache-control": "no-store" } });
  return next();
});

app.use(sessionRenewal());
app.use(siteGate(EARLY_STARTS));

app.use(async (c, next) => {
  c.set("zipFiles", ZIP_FILES);
  c.set("hostEventPageParts", HOST_EVENT_PAGE_PARTS);
  c.set("eventPageParts", EVENT_PAGE_PARTS);
  c.set("assistantCards", ASSISTANT_CARDS);
  // Reactions run after the response, so one that throws is logged and never fails the request.
  const emit: Emit = (name, payload) => {
    for (const reactions of REACTIONS) {
      const react = reactions[name];
      if (!react) continue;
      const reaction = Promise.resolve()
        .then(() => react(c.env, payload))
        .catch((error: unknown) => console.error(`reaction ${name} failed: ${error instanceof Error ? error.message : "unknown error"}`));
      c.executionCtx.waitUntil(reaction);
    }
  };
  c.set("emit", emit);
  await next();
});

for (const path of Object.keys(INSTALL_FILES)) app.get(path, (c) => staticFile(c.req.raw, INSTALL_FILES));
for (const path of Object.keys(OFFLINE_FILES)) {
  app.get(path, async (c) => {
    const respond = OFFLINE_FILES[new URL(c.req.url).pathname];
    if (!respond || c.req.method !== "GET") return notFound();
    const company = await companyFor(c.req.raw, c.env);
    return respond(offlinePage(company ? companyLook(company) : null));
  });
}
app.get(CLIENT_SCRIPT_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get(STYLESHEET_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get(MARKETING_STYLESHEET_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
// Says whether the secrets are set, never what they are, so the deploy can fail when a host could pay and never be upgraded.
app.get("/health", async (c) => {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY } = c.env;
  return Response.json({
    status: "ok",
    version: DEPLOYED_VERSION,
    nightly_finished_at: await nightlyFinishedAt(c.env),
    payments_configured: Boolean(STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET),
    email_configured: Boolean(RESEND_API_KEY),
  });
});
app.get("/robots.txt", () => new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } }));
app.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = PUBLIC_PATHS.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
});
async function isSignedIn(request: Request, env: Env): Promise<boolean> {
  return (await sessionEmail(request, env)) !== null;
}
app.get("/privacy", async (c) => privacyPage(await companyFor(c.req.raw, c.env), await isSignedIn(c.req.raw, c.env)));
app.get("/terms", async (c) => termsPage(await companyFor(c.req.raw, c.env), await isSignedIn(c.req.raw, c.env)));
async function landingResponse(request: Request, env: Env, shown: LandingShown): Promise<Response> {
  const isHost = await isSignedIn(request, env);
  return html(landingPage(isHost, new URL(request.url).origin, shown, currencyFor(requestCountry(request))));
}
app.all("/", async (c) => {
  const kind = SAMPLE_KINDS.find((name) => name === c.req.query("for"));
  if (!kind) return landingResponse(c.req.raw, c.env, "home");
  const url = new URL(c.req.url);
  url.searchParams.delete("for");
  url.pathname = KIND_PATHS[kind];
  return c.redirect(url.href, 301);
});
for (const kind of SAMPLE_KINDS) app.get(KIND_PATHS[kind], (c) => landingResponse(c.req.raw, c.env, kind));
app.get("/pricing", async (c) => {
  const isHost = await isSignedIn(c.req.raw, c.env);
  return html(pricingPage(isHost, new URL(c.req.url).origin, currencyFor(requestCountry(c.req.raw)), isPhotoLocationOn(c.env)));
});
app.get("/organisers", async (c) => organisersPage({ currency: currencyFor(requestCountry(c.req.raw)), isHost: await isSignedIn(c.req.raw, c.env) }));
for (const feature of FEATURES) {
  if (feature.routes) app.route(feature.basePath, feature.routes);
}
// Last, so every feature's routes answer first.
app.all("/e/:token/password", passwordForm);
app.all("/e/*", refusedOrNotFound);

const FIVE_MINUTE_CRON = "*/5 * * * *";
type JobName = "scheduled" | "everyFiveMinutes";

// Each feature's job runs even when an earlier one threw; the run still ends in an error naming the failures.
async function runFeatureJobs(env: Env, job: JobName, label: string): Promise<void> {
  const failed: string[] = [];
  for (const feature of FEATURES) {
    const run = feature[job];
    if (!run) continue;
    try {
      await run(env);
    } catch (error) {
      console.error(`${label} ${feature.name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
      failed.push(feature.name);
    }
  }
  if (failed.length > 0) throw new Error(`${label} jobs failed: ${failed.join(", ")}`);
}

export default {
  async scheduled(controller, env) {
    if (controller.cron === FIVE_MINUTE_CRON) return runFeatureJobs(env, "everyFiveMinutes", "five-minute");
    await runFeatureJobs(env, "scheduled", "nightly");
    await recordNightlyFinished(env, Date.now());
  },
  async fetch(request, env, ctx) {
    return withNoindex(request, await withSecurityHeaders(await app.fetch(request, env, ctx)));
  },
} satisfies ExportedHandler<Env>;
