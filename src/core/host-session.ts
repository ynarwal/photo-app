import type { MiddlewareHandler } from "hono";
import { getCookie, guestName, toHex, type EventRow } from "./event";
import { findSessionEmail, findSignedInHost, isSiteMember, type OwnedEvent, type SignedInHost } from "./queries";
import { hostOnly, keepOutOfCache, notFound } from "./html";
import type { HostEnv } from "./feature";

export type { OwnedEvent };

export const SESSION_COOKIE = "session";
export const SESSION_TTL_S = 30 * 24 * 60 * 60;
const HOST_NAME = "Host";

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

export function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

const SESSION_LOOKUPS = new WeakMap<Request, Promise<string | null>>();

export function sessionEmail(request: Request, env: Env): Promise<string | null> {
  const cached = SESSION_LOOKUPS.get(request);
  if (cached) return cached;
  const lookup = readSessionEmail(request, env);
  SESSION_LOOKUPS.set(request, lookup);
  return lookup;
}

async function readSessionEmail(request: Request, env: Env): Promise<string | null> {
  const tokenHash = await sessionHash(request);
  return tokenHash === null ? null : findSessionEmail(env, tokenHash);
}

// For queries that look the session up themselves, so they can run beside sessionEmail. It proves nothing: the session may have expired.
export async function sessionHash(request: Request): Promise<string | null> {
  const token = getCookie(request, SESSION_COOKIE);
  return token ? hashToken(token) : null;
}

declare const HOSTS: unique symbol;

export type EventHost = { readonly [HOSTS]: true; role: "host"; eventId: number };

// The only place that decides whether the signed-in person hosts this event, and the only place that builds an EventHost.
// A personal event's creator hosts it. A company event is hosted by its site's current members, the creator only while one.
// Guests and personal events cost no query.
export async function eventHost(request: Request, env: Env, event: { id: number; host_email: string; site_id: number | null }): Promise<EventHost | null> {
  const email = await sessionEmail(request, env);
  if (email === null) return null;
  const host = { role: "host", eventId: event.id } as EventHost;
  if (event.site_id === null) return email === event.host_email ? host : null;
  return (await isSiteMember(env, event.site_id, email)) ? host : null;
}

async function signedInHost(request: Request, env: Env, id: string): Promise<SignedInHost | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const host = await findSignedInHost(env, await hashToken(token), id);
  SESSION_LOOKUPS.set(request, Promise.resolve(host?.email ?? null));
  return host;
}

// The only place that builds an OwnedEvent: handlers that take one never check ownership again.
export async function ownedEvent(request: Request, env: Env, id: string): Promise<OwnedEvent | Response> {
  const host = await signedInHost(request, env, id);
  if (host?.event) return host.event;
  const url = new URL(request.url);
  const isPage = request.method === "GET";
  if (isPage && url.searchParams.has("sign-in")) return Response.redirect(new URL(`/login?next=${encodeURIComponent(url.pathname)}`, url).href, 302);
  if (host || isPage) return hostOnly();
  return Response.redirect(new URL("/login", url).href, 302);
}

// The gate in front of every route under HOST_EVENT_BASE_PATH: an event the signed-in host may manage, then that event on c.var.event.
export function ownedEventGate(): MiddlewareHandler<HostEnv> {
  return async (c, next) => {
    // Hono also routes HEAD and percent-decoded paths here; they have always got 404.
    const isHead = c.req.method === "HEAD";
    const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
    const id = c.req.param("id");
    if (isHead || wasEncoded || id === undefined) return notFound();
    const event = await ownedEvent(c.req.raw, c.env, id);
    if (event instanceof Response) return event;
    c.set("event", event);
    await next();
    const isPage = c.res.headers.get("content-type")?.startsWith("text/html") === true;
    if (isPage) keepOutOfCache(c.res);
    return undefined;
  };
}

export async function actingName(request: Request, env: Env, event: EventRow): Promise<string | null> {
  const name = guestName(request);
  if (name) return name;
  return (await eventHost(request, env, event)) ? HOST_NAME : null;
}
