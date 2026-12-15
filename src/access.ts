import { eventHost } from "./core/host-session";
import { findEvent, findLockedEvent, isPreloadedOpen, type LockedEvent } from "./core/queries";
import { PASSWORD_MAX, getCookie, hashPassword, toHex } from "./core/event";
import { ATTEMPT_WINDOW_MS } from "./expiry";
import { badRequest, escapeHtml, notFound, safeHtml } from "./core/html";
import { joinScreen } from "./join";
import { guestHead } from "./wrapper";

const PASSWORD_COOKIE = "event_access";
const PASSWORD_COOKIE_TTL_S = 30 * 24 * 60 * 60;
const ATTEMPT_LIMIT = 10;
const PASSWORD_PATH_PATTERN = /^\/e\/([^/]+)\/password$/;
const EVENT_ANY_PATH_PATTERN = /^\/e\/([^/]+)(\/.*)?$/;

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
  return joinScreen({ title: event.name, head: guestHead(event) }, "This event is password protected.", form, null, status);
}

async function submitPassword(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findLockedEvent(token, env);
  if (!event) {
    const open = await findEvent(token, env);
    return open ? new Response(null, { status: 303, headers: { location: `/e/${token}` } }) : notFound();
  }
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM password_attempts WHERE event_id = ? AND ip = ? AND attempted_at > ?")
    .bind(event.id, ip, Date.now() - ATTEMPT_WINDOW_MS)
    .first<{ n: number }>();
  if (recent!.n >= ATTEMPT_LIMIT) return passwordPrompt(event, "Too many wrong passwords. Try again in a few minutes.", 429);
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "").slice(0, PASSWORD_MAX);
  const attempt = new TextEncoder().encode(await hashPassword(password, event.password_salt));
  const stored = new TextEncoder().encode(event.password_hash);
  const isCorrect = attempt.byteLength === stored.byteLength && crypto.subtle.timingSafeEqual(attempt, stored);
  if (!isCorrect) {
    await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, ?, ?)").bind(event.id, ip, Date.now()).run();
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
  const match = EVENT_ANY_PATH_PATTERN.exec(pathname);
  if (!match || match[2] === "/manifest.webmanifest") return null;
  if (isPreloadedOpen(env, match[1]!)) return null;
  const event = await findLockedEvent(match[1]!, env);
  if (!event) return null;
  if (getCookie(request, PASSWORD_COOKIE) === (await accessValue(event))) return null;
  if (await eventHost(request, env, event)) return null;
  if (match[2] === undefined && request.method === "GET") return passwordPrompt(event, "", 401);
  return badRequest("Password required.", 401);
}

// Handles the password form, and blocks every other /e/ route until the password is entered.
export async function accessRoute(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const passwordMatch = PASSWORD_PATH_PATTERN.exec(pathname);
  if (passwordMatch) return submitPassword(request, env, passwordMatch[1]!);
  return passwordGate(request, env, pathname);
}
