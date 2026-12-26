export type EventRow = { id: number; host_email: string; name: string; event_date: string; end_date: string | null; share_token: string; expires_at: number; site_id: number | null; site_origin: string | null };

export type Plan = "before_pricing" | "free" | "guests_25" | "guests_50" | "guests_100" | "guests_250" | "guests_500";

// The slideshow, the guestbook and the host controls (approval, a password or invite-only, and the surprise reveal)
// come with a paid plan. Events made before pricing keep them.
export function hasPaidFeatures(plan: Plan): boolean {
  return plan !== "free";
}

export function paidPlanOnly(): Response {
  return new Response("Approval, the AI photo check, saving photo locations, a password, invite-only and the surprise reveal come with a paid plan.", { status: 403, headers: { "content-type": "text/plain" } });
}

export const DAY_MS = 24 * 60 * 60 * 1000;
export const EVENT_LIFETIME_MS = 90 * DAY_MS;
export const PAID_EVENT_LIFETIME_MS = 365 * DAY_MS;
export const KEPT_AFTER_DATE_DAYS = 30;

// The soonest an event may expire because of its date. A date over two years after creation sets no limit,
// so a mistyped year can't keep an event for good.
export const KEPT_FOR_DATE_SQL = `(CASE WHEN event_date <= date(created_at / 1000, 'unixepoch', '+2 years') THEN strftime('%s', event_date) * 1000 + ${KEPT_AFTER_DATE_DAYS * DAY_MS} ELSE 0 END)`;

export const EVENT_LIVE = `COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) > ?`;


// Rows created by code from before the expiry migration have no expires_at.
// Null for main-site events. `events` is the events table's name or alias in the query.
export function eventSiteOrigin(events: string): string {
  return `(SELECT 'https://' || site_hostnames.hostname FROM site_hostnames WHERE site_hostnames.site_id = ${events}.site_id AND site_hostnames.is_primary = 1) AS site_origin`;
}

export const EVENT_SITE_ORIGIN = eventSiteOrigin("events");

// The live theme's JSON on a paid company event, else NULL.
export function eventSiteTheme(events: string): string {
  return `CASE WHEN ${events}.plan = 'free' OR ${events}.site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = ${events}.site_id ORDER BY version DESC LIMIT 1) END AS site_theme`;
}

export const EVENT_SITE_THEME = eventSiteTheme("events");

export const EVENT_COLUMNS = `id, host_email, name, event_date, end_date, share_token, COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) AS expires_at, site_id, ${EVENT_SITE_ORIGIN}`;

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export function getCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

export function newShareToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export const INVITE_COOKIE = "invite";
export const GUEST_COOKIE = "guest_name";
export const GUEST_NAME_MAX = 100;
export const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
const GUEST_ID_PATTERN = /^[0-9a-f-]{36}$/;

export function guestName(request: Request): string | null {
  const raw = getCookie(request, GUEST_COOKIE);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

// Safari keeps a name the page saved for 7 days, and one the server sent for the whole year. The page still has to change it, so it isn't HttpOnly.
export function guestNameSetCookie(name: string): string {
  return `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`;
}

// Sends back the name the page saved, so it lasts. Not for slow requests: the guest may have changed their name since.
export function keepGuestName(request: Request, response: Response): Response {
  const name = guestName(request);
  if (name && name.length <= GUEST_NAME_MAX) response.headers.append("set-cookie", guestNameSetCookie(name));
  return response;
}

export function guestIdCookie(token: string): string {
  return `guest_id_${token}`;
}

export type GuestIdCookie = { id: string; signature: string | null };

// The cookie is "id.signature", or a bare id given out before ids were signed. See src/core/guest-id.ts.
export function readGuestIdCookie(request: Request, token: string): GuestIdCookie | null {
  const [id, signature, ...rest] = (getCookie(request, guestIdCookie(token)) ?? "").split(".");
  const isWellFormed = id !== undefined && GUEST_ID_PATTERN.test(id) && rest.length === 0;
  return isWellFormed ? { id, signature: signature ?? null } : null;
}

// Who the visitor says they are, unchecked. Enough to show a guest their own photos; anything that counts a guest uses signedGuestId.
export function guestId(request: Request, token: string): string | null {
  return readGuestIdCookie(request, token)?.id ?? null;
}

function eventGuestIdCookie(eventId: number): string {
  return `guest_event_${eventId}`;
}

// The same guest id kept under the event, so a guest is still the same guest after the host makes a new link.
export function eventGuestId(request: Request, eventId: number): string | null {
  const raw = getCookie(request, eventGuestIdCookie(eventId));
  return raw && GUEST_ID_PATTERN.test(raw) ? raw : null;
}

export function eventGuestIdSetCookie(eventId: number, id: string): string {
  return `${eventGuestIdCookie(eventId)}=${id}; Path=/e; Max-Age=${GUEST_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 200;
export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_ITERATIONS = 100000;

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PASSWORD_ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

// Which of likes and comments the host has left on.
export type Reactions = { likes: boolean; comments: boolean };

export function reactionsOf(event: { likes_enabled: number; comments_enabled: number }): Reactions {
  return { likes: event.likes_enabled === 1, comments: event.comments_enabled === 1 };
}
