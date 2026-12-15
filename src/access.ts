import { eventHost, getCookie, toHex } from "./auth";
import { EVENT_COLUMNS, EVENT_LIVE, ATTEMPT_WINDOW_MS, type EventRow } from "./expiry";
import { badRequest, escapeHtml, notFound, safeHtml } from "./html";
import { joinScreen } from "./join";
import { guestHead } from "./wrapper";
import type { RevealColumns } from "./reveal";
import type { Plan } from "./plans";

const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function newShareToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

declare const OPEN: unique symbol;

// Only this file builds an OpenEvent, so a handler holding one got it through the event link.
export type OpenEvent = EventRow & RevealColumns & { readonly [OPEN]: true; just_me: number; approval_required: number; plan: Plan };

// Open events found by preloadOpenEvent, per request env, so the gates and findEvent share one query.
const PRELOADED = new WeakMap<object, Map<string, OpenEvent>>();
const EVENT_PATH_TOKEN_PATTERN = /^\/e\/([0-9a-f]{32})(\/|$)/;
const PHOTO_FILE_PRELOAD_PATTERN = /^\/e\/([0-9a-f]{32})\/photos\/([0-9a-f-]{36})\/(thumb|display|original)$/;

export type PreloadedPhoto = { approved: number; held: number; guest_id: string | null; content_type: string; is_co_uploader: number };

// The photo row fetched together with its open event, for photo file requests. Null when the photo isn't in that event.
const PRELOADED_PHOTOS = new WeakMap<object, Map<string, PreloadedPhoto | null>>();

export function takePreloadedPhoto(env: Env, id: string): PreloadedPhoto | null | undefined {
  const photos = PRELOADED_PHOTOS.get(env);
  const photo = photos?.get(id);
  photos?.delete(id);
  return photo;
}

type PhotoJoinRow = OpenEvent & {
  photo_approved: number | null;
  photo_held: number | null;
  photo_guest_id: string | null;
  photo_content_type: string | null;
  photo_is_co_uploader: number | null;
};

// One query for the event and the photo, so serving a file costs a single D1 round trip.
async function preloadOpenPhotoFile(env: Env, request: Request, token: string, photoId: string): Promise<Env> {
  const gid = guestId(request, token);
  // Without a guest id there is no co-uploader to look for.
  const coUploaderFlag = gid
    ? "EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?) AS photo_is_co_uploader"
    : "0 AS photo_is_co_uploader";
  const row = await env.DB.prepare(
    `WITH open_event AS (
       SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, plan FROM events
       WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL
     )
     SELECT open_event.*, photos.approved AS photo_approved, photos.held AS photo_held, photos.guest_id AS photo_guest_id, photos.content_type AS photo_content_type,
       ${coUploaderFlag}
     FROM open_event LEFT JOIN photos ON photos.event_id = open_event.id AND photos.id = ?`,
  )
    .bind(...(gid ? [token, Date.now(), gid, photoId] : [token, Date.now(), photoId]))
    .first<PhotoJoinRow>();
  if (!row) return env;
  const { photo_approved, photo_held, photo_guest_id, photo_content_type, photo_is_co_uploader, ...event } = row;
  const photo =
    photo_content_type === null
      ? null
      : { approved: photo_approved!, held: photo_held!, guest_id: photo_guest_id, content_type: photo_content_type, is_co_uploader: photo_is_co_uploader! };
  const requestEnv: Env = Object.create(env);
  PRELOADED.set(requestEnv, new Map([[token, event]]));
  PRELOADED_PHOTOS.set(requestEnv, new Map([[photoId, photo]]));
  return requestEnv;
}

// Looks up an event that is live, not invite-only and has no password. Returns the env to use for the rest of the request.
export async function preloadOpenEvent(env: Env, request: Request, pathname: string): Promise<Env> {
  const fileMatch = PHOTO_FILE_PRELOAD_PATTERN.exec(pathname);
  if (fileMatch) return preloadOpenPhotoFile(env, request, fileMatch[1]!, fileMatch[2]!);
  const match = EVENT_PATH_TOKEN_PATTERN.exec(pathname);
  if (!match) return env;
  const token = match[1]!;
  const event = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, plan FROM events WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL`,
  )
    .bind(token, Date.now())
    .first<OpenEvent>();
  if (!event) return env;
  const requestEnv: Env = Object.create(env);
  PRELOADED.set(requestEnv, new Map([[token, event]]));
  return requestEnv;
}

export function isPreloadedOpen(env: Env, token: string): boolean {
  return PRELOADED.get(env)?.has(token) ?? false;
}

export async function findEvent(token: string, env: Env): Promise<OpenEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const preloaded = PRELOADED.get(env);
  const event = preloaded?.get(token);
  if (event) {
    preloaded!.delete(token);
    return event;
  }
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, plan FROM events WHERE share_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<OpenEvent>();
}

export const GUEST_COOKIE = "guest_name";
export const GUEST_NAME_MAX = 100;
export const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
const HOST_NAME = "Host";
const GUEST_ID_PATTERN = /^[0-9a-f-]{36}$/;

function guestName(request: Request): string | null {
  const raw = getCookie(request, GUEST_COOKIE);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

function guestIdCookie(token: string): string {
  return `guest_id_${token}`;
}

export function guestId(request: Request, token: string): string | null {
  const raw = getCookie(request, guestIdCookie(token));
  return raw && GUEST_ID_PATTERN.test(raw) ? raw : null;
}

export function guestIdSetCookie(token: string, id: string): string {
  return `${guestIdCookie(token)}=${id}; Path=/e/${token}; Max-Age=${GUEST_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

export async function actingName(request: Request, env: Env, event: EventRow): Promise<string | null> {
  const name = guestName(request);
  if (name) return name;
  return (await eventHost(request, env, event)) ? HOST_NAME : null;
}

export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 200;
const PASSWORD_COOKIE = "event_access";
const PASSWORD_COOKIE_TTL_S = 30 * 24 * 60 * 60;
const PASSWORD_ITERATIONS = 100000;
const ATTEMPT_LIMIT = 10;
const PASSWORD_PATH_PATTERN = /^\/e\/([^/]+)\/password$/;
const EVENT_ANY_PATH_PATTERN = /^\/e\/([^/]+)(\/.*)?$/;

type LockedEvent = EventRow & { password_hash: string; password_salt: string; password_version: number };

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PASSWORD_ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

async function accessValue(event: LockedEvent): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${event.password_hash}:${event.password_version}`));
  return toHex(new Uint8Array(digest));
}

async function findLockedEvent(token: string, env: Env): Promise<LockedEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  return env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, password_hash, password_salt, password_version FROM events WHERE share_token = ? AND password_hash IS NOT NULL AND ${EVENT_LIVE}`,
  )
    .bind(token, Date.now())
    .first<LockedEvent>();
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
