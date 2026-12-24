import type { Context, MiddlewareHandler } from "hono";
import type { EventRow } from "./event";
import type { AppEnv } from "./feature";
import { dropEarlyFile } from "./early-files/queries";
import type { EarlyStart } from "./early-reads";
import { eventHost, sessionEmail } from "./host-session";
import { OFFLINE_PATH, SHARE_ORIGIN, WORKER_PATH, notFound, styleText } from "./html";
import { iconLinks } from "./safe-html";
import { notFoundPage, type CompanyLook } from "../pages/not-found";
import { themeIconUrl } from "./theme";
import { themeCss } from "./theme-css";
import { findCompanySite, findEventPlacement, preloadOpenEvent, requestHostname, type CompanySite, type EventTokenKind, type PlacedEvent } from "./queries";

export type Site = { kind: "main" } | { kind: "company"; id: number };

const MAIN_SITE: Site = { kind: "main" };
const NEUTRAL_LOOK: CompanyLook = { appName: "", css: "", icons: "" };
export const MAIN_HOSTNAMES = [new URL(SITE_ORIGIN).hostname, REDIRECT_DOMAIN];

// A company's address serves only these: the paths a guest's link leads to, and the files a guest page or email loads.
// Our own preview image is not one of them: a company's pages show its own, or none.
const EVENT_TOKEN_PATHS: [EventTokenKind, RegExp][] = [
  ["share", /^\/e\/([0-9a-f]{32})(\/|$)/],
  ["invite", /^\/i\/([0-9a-f]{32})$/],
  ["download", /^\/download\/([0-9a-f]{32})\.zip$/],
  ["unsubscribe", /^\/unsubscribe\/([0-9a-f]{32})$/],
];
const PHOTO_FILE_PATH = /\/(thumb|display|original)$/;
const GUEST_PAGE_FILES = [WORKER_PATH, OFFLINE_PATH, "/icon.svg", "/icon-180.png", "/icon-512.png", "/privacy", "/terms", "/robots.txt"];
const GUEST_PAGE_FOLDERS = ["/fonts/", "/assets/", "/site-icons/", "/site-previews/", "/site-fonts/", "/site-headers/", "/theme/"];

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

// The company whose address the request came to. A hostname with no row is the main site, as every hostname was before companies.
export async function companyFor(request: Request, env: Env): Promise<CompanySite | null> {
  const hostname = requestHostname(request);
  if (MAIN_HOSTNAMES.includes(hostname)) return null;
  return findCompanySite(env, hostname);
}

export function companyLook(company: CompanySite): CompanyLook {
  const { theme } = company;
  return { appName: theme?.appName ?? company.name, css: theme ? styleText(themeCss(theme, company.id)) : "", icons: iconLinks(themeIconUrl(company.id, theme)) };
}

// The 500 page's look. When the database is down too, an address that isn't ours shows neither our name nor a company's.
export async function errorLook(request: Request, env: Env): Promise<CompanyLook | null> {
  const hostname = requestHostname(request);
  if (MAIN_HOSTNAMES.includes(hostname)) return null;
  try {
    const company = await findCompanySite(env, hostname);
    return company ? companyLook(company) : null;
  } catch {
    return NEUTRAL_LOOK;
  }
}

function isHtmlNotFound(response: Response): boolean {
  return response.status === 404 && (response.headers.get("content-type") ?? "").startsWith("text/html");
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

function companyNotFound(company: CompanySite): Response {
  return new Response(notFoundPage(companyLook(company)), { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

// A signed-in host's session is read beside the event, not after it. A failed read throws where a gate or route awaits it.
// Most photo files are public and never ask who is signed in, so they skip it.
function preloadWithSession(env: Env, request: Request, earlyStarts: EarlyStart[]): Promise<Env> {
  const { pathname } = new URL(request.url);
  if (!PHOTO_FILE_PATH.test(pathname)) sessionEmail(request, env).catch(() => null);
  return preloadOpenEvent(env, request, pathname, earlyStarts);
}

async function eventRefusal(c: Context<AppEnv>, kind: EventTokenKind, token: string, earlyStarts: EarlyStart[]): Promise<Response | null> {
  const request = c.req.raw;
  const hostname = requestHostname(request);
  // The open event's preload looks up the hostname in the same query, so a guest's request costs no extra round trip.
  if (kind === "share") c.env = await preloadWithSession(c.env, request, earlyStarts);
  const placement = await findEventPlacement(c.env, hostname, kind, token);
  if (!placement) return null;
  const site = MAIN_HOSTNAMES.includes(hostname) ? MAIN_SITE : siteWithId(placement.requestSiteId);
  return offSiteRefusal(request, c.env, site, placement.event);
}

// Runs before every route, on the path as sent, because Hono also routes percent-decoded paths. On a company's address
// a not-found page, from here or from any route, names the company's app and wears its theme instead of ours.
// The invite email form is a 404 on some pages and already wears the theme, so it stays.
export function siteGate(earlyStarts: EarlyStart[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { pathname } = new URL(c.req.url);
    const tokenPath = eventTokenPath(pathname);
    const isGuestPageFile = GUEST_PAGE_FILES.includes(pathname) || GUEST_PAGE_FOLDERS.some((folder) => pathname.startsWith(folder));
    if (!tokenPath && !isGuestPageFile) {
      const company = await companyFor(c.req.raw, c.env);
      return company ? companyNotFound(company) : next();
    }
    const refusal = tokenPath ? await eventRefusal(c, tokenPath.kind, tokenPath.token, earlyStarts) : null;
    if (refusal) c.res = refusal;
    else await next();
    void dropEarlyFile(c.env);
    if (!isHtmlNotFound(c.res) || c.var.isInviteForm) return;
    const company = await companyFor(c.req.raw, c.env);
    if (company) c.res = companyNotFound(company);
  };
}
