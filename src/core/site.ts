import type { MiddlewareHandler } from "hono";
import type { EventRow } from "./event";
import type { AppEnv } from "./feature";
import { eventHost } from "./host-session";
import { OFFLINE_PATH, SHARE_ORIGIN, WORKER_PATH, notFound } from "./html";
import { findEventPlacement, findSiteId, preloadOpenEvent, requestHostname, type EventTokenKind, type PlacedEvent } from "./queries";

export type Site = { kind: "main" } | { kind: "company"; id: number };

const MAIN_SITE: Site = { kind: "main" };
const MAIN_HOSTNAMES = [new URL(SITE_ORIGIN).hostname, REDIRECT_DOMAIN];

// A company's address serves only these: the paths a guest's link leads to, and the files a guest page loads.
const EVENT_TOKEN_PATHS: [EventTokenKind, RegExp][] = [
  ["share", /^\/e\/([0-9a-f]{32})(\/|$)/],
  ["invite", /^\/i\/([0-9a-f]{32})$/],
  ["download", /^\/download\/([0-9a-f]{32})\.zip$/],
  ["unsubscribe", /^\/unsubscribe\/([0-9a-f]{32})$/],
];
const GUEST_PAGE_FILES = [WORKER_PATH, OFFLINE_PATH, "/icon.svg", "/icon-180.png", "/icon-512.png", "/preview.png", "/privacy", "/terms", "/robots.txt"];
const GUEST_PAGE_FOLDERS = ["/fonts/", "/assets/"];

export function originFor(event: Pick<EventRow, "site_origin">): string {
  return event.site_origin ?? SHARE_ORIGIN;
}

function eventTokenPath(pathname: string): { kind: EventTokenKind; token: string } | null {
  for (const [kind, pattern] of EVENT_TOKEN_PATHS) {
    const token = pattern.exec(pathname)?.[1];
    if (token) return { kind, token };
  }
  return null;
}

function siteWithId(id: number | null): Site {
  return id === null ? MAIN_SITE : { kind: "company", id };
}

// A hostname with no row is the main site, as every hostname was before companies.
export async function siteFor(request: Request, env: Env): Promise<Site> {
  const hostname = requestHostname(request);
  if (MAIN_HOSTNAMES.includes(hostname)) return MAIN_SITE;
  return siteWithId(await findSiteId(env, hostname));
}

// An event answers only on its own site. On the main site its host still reaches it, and a guest's page visit
// is sent to the company's address.
async function offSiteRefusal(request: Request, env: Env, site: Site, event: PlacedEvent): Promise<Response | null> {
  if (site.kind === "company") return event.site_id === site.id ? null : notFound();
  if (event.site_id === null) return null;
  if (await eventHost(request, env, event)) return null;
  const isPageVisit = request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
  const companyOrigin = event.site_origin;
  if (!isPageVisit || companyOrigin === null) return notFound();
  const url = new URL(request.url);
  return new Response(null, { status: 302, headers: { location: `${companyOrigin}${url.pathname}${url.search}`, "cache-control": "no-store" } });
}

// Runs before every route, on the path as sent, because Hono also routes percent-decoded paths.
export function siteGate(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const request = c.req.raw;
    const hostname = requestHostname(request);
    const { pathname } = new URL(request.url);
    const tokenPath = eventTokenPath(pathname);
    if (tokenPath) {
      const { kind, token } = tokenPath;
      // The open event's preload looks up the hostname in the same query, so a guest's request costs no extra round trip.
      if (kind === "share") c.env = await preloadOpenEvent(c.env, request, pathname);
      const placement = await findEventPlacement(c.env, hostname, kind, token);
      if (!placement) return next();
      const site = MAIN_HOSTNAMES.includes(hostname) ? MAIN_SITE : siteWithId(placement.requestSiteId);
      return (await offSiteRefusal(request, c.env, site, placement.event)) ?? next();
    }
    const isGuestPageFile = GUEST_PAGE_FILES.includes(pathname) || GUEST_PAGE_FOLDERS.some((folder) => pathname.startsWith(folder));
    if (isGuestPageFile) return next();
    const site = await siteFor(request, c.env);
    return site.kind === "company" ? notFound() : next();
  };
}
