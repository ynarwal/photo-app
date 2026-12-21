import type { Context, MiddlewareHandler } from "hono";
import { eventHost } from "./host-session";
import {
  countPasswordAttempts,
  findEvent,
  findInviteOnlyEvent,
  findLockedEvent,
  hasInvite,
  isPreloadedOpen,
  preloadOpenEvent,
  recordPasswordAttempt,
  type InviteGateEvent,
  type LockedEvent,
} from "./queries";
import { ATTEMPT_WINDOW_MS, PASSWORD_MAX, getCookie, hasPaidFeatures, hashPassword, toHex } from "./event";
import { APP_NAME, badRequest, escapeHtml, notFound, previewTags, safeHtml, type SafeHtml } from "./html";
import type { EventEnv } from "./feature";
import { joinScreen } from "./join-screen";
import { guestHead, guestIcon, guestTitle, themeStyle } from "./layout";
import { originFor } from "./site";

export const INVITE_COOKIE = "invite";
const PASSWORD_COOKIE = "event_access";
const PASSWORD_COOKIE_TTL_S = 30 * 24 * 60 * 60;
const ATTEMPT_LIMIT = 10;
const EVENT_ROUTE_PATTERN = /^\/e\/([0-9a-f]{32})(\/.*)?$/;

async function accessValue(event: LockedEvent): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${event.password_hash}:${event.password_version}`));
  return toHex(new Uint8Array(digest));
}

function passwordPrompt(event: LockedEvent, error: string, status: number): Promise<Response> {
  const alert = error ? safeHtml`<p role="alert">${escapeHtml(error)}</p>` : safeHtml``;
  const form = safeHtml`<form method="post" action="/e/${escapeHtml(event.share_token)}/password">
${alert}
<label>Password <input type="password" name="password" maxlength="${escapeHtml(String(PASSWORD_MAX))}" required autocomplete="current-password" autofocus></label>
<button type="submit">Continue</button>
</form>`;
  const siteTheme = event.site_theme;
  return joinScreen({ title: guestTitle(event, siteTheme), head: guestHead(event, siteTheme, "inline"), icon: guestIcon(siteTheme) }, "This event is password protected. Ask the host for it.", form, null, status);
}

async function submitPassword(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findLockedEvent(token, env);
  if (!event) {
    const open = await findEvent(token, env);
    return open ? new Response(null, { status: 303, headers: { location: `/e/${token}` } }) : notFound();
  }
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const recent = await countPasswordAttempts(env, event.id, ip, Date.now() - ATTEMPT_WINDOW_MS);
  if (recent >= ATTEMPT_LIMIT) return passwordPrompt(event, "Too many wrong passwords. Try again in a few minutes.", 429);
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "").slice(0, PASSWORD_MAX);
  const attempt = new TextEncoder().encode(await hashPassword(password, event.password_salt));
  const stored = new TextEncoder().encode(event.password_hash);
  const isCorrect = attempt.byteLength === stored.byteLength && crypto.subtle.timingSafeEqual(attempt, stored);
  if (!isCorrect) {
    await recordPasswordAttempt(env, event.id, ip);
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
  const match = EVENT_ROUTE_PATTERN.exec(pathname);
  if (!match || match[2] === "/manifest.webmanifest") return null;
  if (isPreloadedOpen(env, match[1]!)) return null;
  const event = await findLockedEvent(match[1]!, env);
  if (!event) return null;
  if (getCookie(request, PASSWORD_COOKIE) === (await accessValue(event))) return null;
  if (await eventHost(request, env, event)) return null;
  if (match[2] === undefined && request.method === "GET") return passwordPrompt(event, "", 401);
  return badRequest("Password required.", 401);
}

// Blocks every /e/ route of an invite-only event unless the visitor holds an invite or is the host.
export async function inviteGate(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const match = EVENT_ROUTE_PATTERN.exec(pathname);
  if (!match) return null;
  if (isPreloadedOpen(env, match[1]!)) return null;
  const event = await findInviteOnlyEvent(env, match[1]!);
  if (!event) return null;
  if (await hasInvite(env, event.id, getCookie(request, INVITE_COOKIE) ?? "")) return null;
  if (await eventHost(request, env, event)) return null;
  const isEventPage = pathname === `/e/${match[1]}` && request.method === "GET";
  if (!isEventPage) return notFound();
  const form = safeHtml`<form method="post" action="/e/${escapeHtml(match[1]!)}/invite-link">
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="off" autofocus></label>
<button type="submit">Email me my link</button>
</form>`;
  return joinScreen(inviteOnlyLook(event), "This event is invite-only. Enter your email and we’ll send your personal link if you’re invited.", form, null);
}

// Named after the app, never the event, so the screen doesn't say which event the link is for.
function inviteOnlyLook(event: InviteGateEvent): { title: string; head: SafeHtml; icon: string | null } {
  const theme = event.site_theme?.theme;
  const description = "Add your photos to an event";
  if (!theme) return { title: APP_NAME, head: safeHtml`<meta name="robots" content="noindex">${previewTags(APP_NAME, description)}`, icon: null };
  const preview = previewTags(theme.appName, description, { appName: theme.appName, origin: originFor(event) });
  return { title: theme.appName, head: safeHtml`<meta name="robots" content="noindex">${preview}${themeStyle(theme)}`, icon: guestIcon(event.site_theme) };
}

// For an /e/ path no route answers: the invite or password refusal it would meet on a route, otherwise not found.
export async function refusedOrNotFound(c: Context<{ Bindings: Env }>): Promise<Response> {
  const path = new URL(c.req.url).pathname;
  const env = await preloadOpenEvent(c.env, c.req.raw, path);
  return (await inviteGate(c.req.raw, env, path)) ?? (await passwordGate(c.req.raw, env, path)) ?? notFound();
}

// The password page's form posts here. Other methods are not found, once the invite check passes.
// Hono also routes a percent-encoded path here, which the form never posts to, so that gets refusedOrNotFound.
export async function passwordForm(c: Context<{ Bindings: Env }>): Promise<Response> {
  const path = new URL(c.req.url).pathname;
  const wasEncoded = c.req.path !== path;
  if (wasEncoded) return refusedOrNotFound(c);
  const env = await preloadOpenEvent(c.env, c.req.raw, path);
  const notInvited = await inviteGate(c.req.raw, env, path);
  if (notInvited) return notInvited;
  return submitPassword(c.req.raw, env, path.split("/")[2] ?? "");
}

// In front of the invite link request, which inviteGate's form posts to, so no gate stops it.
// Hono also routes a percent-encoded path there, which the route never answered, so that gets refusedOrNotFound.
export function inviteLinkGate(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
    if (!wasEncoded) return next();
    return refusedOrNotFound(c);
  };
}

// The invite and password gates, in that order, then the event itself on c.var.event.
// The token comes from the path as sent, because Hono decodes it and the gates must see what findEvent sees.
export function eventGate(checks = { password: true }): MiddlewareHandler<EventEnv> {
  return async (c, next) => {
    const path = new URL(c.req.url).pathname;
    const env = await preloadOpenEvent(c.env, c.req.raw, path);
    // Handlers get the preloaded env too, so a photo file reuses the photo row fetched with its event.
    c.env = env;
    const notInvited = await inviteGate(c.req.raw, env, path);
    if (notInvited) return notInvited;
    const locked = checks.password ? await passwordGate(c.req.raw, env, path) : null;
    if (locked) return locked;
    // Hono also routes HEAD and percent-decoded paths here, which no event route answers.
    const isHead = c.req.method === "HEAD";
    const wasEncoded = c.req.path !== path;
    if (isHead || wasEncoded) return notFound();
    const event = await findEvent(path.split("/")[2] ?? "", env);
    if (!event) return notFound();
    c.set("event", event);
    return next();
  };
}

// Goes after eventGate. The refusal is the feature's own, because paid features refuse in different ways.
export function paidOnly(refusal: () => Response): MiddlewareHandler<EventEnv> {
  return async (c, next) => {
    if (!hasPaidFeatures(c.var.event.plan)) return refusal();
    return next();
  };
}
