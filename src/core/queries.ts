import { EVENT_COLUMNS, EVENT_LIVE, guestId, type EventRow, type Plan } from "./event";
import type { EventsRow, SessionsRow } from "./db-rows.generated";

const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

declare const OPEN: unique symbol;

// Only this file builds an OpenEvent, so a handler holding one got it through the event link.
export type OpenEvent = EventRow & { readonly [OPEN]: true; reveal_mode: string; reveal_at: number | null; just_me: number; approval_required: number; flag_photos: number; photo_map: number; likes_enabled: number; comments_enabled: number; plan: Plan };

// Open events found by preloadOpenEvent, per request env, so the gates and findEvent share one query.
const PRELOADED = new WeakMap<object, Map<string, OpenEvent>>();
const EVENT_PATH_TOKEN_PATTERN = /^\/e\/([0-9a-f]{32})(\/|$)/;
const PHOTO_FILE_PRELOAD_PATTERN = /^\/e\/([0-9a-f]{32})\/photos\/([0-9a-f-]{36})\/(thumb|display|original)$/;

export type PreloadedPhoto = { approved: number; held: number; guest_id: string | null; content_type: string; awaiting_original: number; is_co_uploader: number };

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
  photo_awaiting_original: number | null;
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
       SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan FROM events
       WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL
     )
     SELECT open_event.*, photos.approved AS photo_approved, photos.held AS photo_held, photos.guest_id AS photo_guest_id, photos.content_type AS photo_content_type, photos.awaiting_original AS photo_awaiting_original,
       ${coUploaderFlag}
     FROM open_event LEFT JOIN photos ON photos.event_id = open_event.id AND photos.id = ?`,
  )
    .bind(...(gid ? [token, Date.now(), gid, photoId] : [token, Date.now(), photoId]))
    .first<PhotoJoinRow>();
  if (!row) return env;
  const { photo_approved, photo_held, photo_guest_id, photo_content_type, photo_awaiting_original, photo_is_co_uploader, ...event } = row;
  const photo =
    photo_content_type === null
      ? null
      : { approved: photo_approved!, held: photo_held!, guest_id: photo_guest_id, content_type: photo_content_type, awaiting_original: photo_awaiting_original ?? 0, is_co_uploader: photo_is_co_uploader! };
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
    `SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan FROM events WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL`,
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
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan FROM events WHERE share_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<OpenEvent>();
}

export type LockedEvent = EventRow & { password_hash: string; password_salt: string; password_version: number };

export async function findLockedEvent(token: string, env: Env): Promise<LockedEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  return env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, password_hash, password_salt, password_version FROM events WHERE share_token = ? AND password_hash IS NOT NULL AND ${EVENT_LIVE}`,
  )
    .bind(token, Date.now())
    .first<LockedEvent>();
}

declare const OWNED: unique symbol;

// Only ownedEvent in host-session.ts asks for one, so handlers that take an OwnedEvent never check ownership again.
export type OwnedEvent = EventRow & {
  readonly [OWNED]: true;
  extended: number;
  kit_line: string | null;
  faces_enabled: number;
  protected: number;
  cover_photo_id: string | null;
  welcome_note: string | null;
  welcome_signature: string | null;
  checklist_done: string;
  approval_required: number;
  flag_photos: number;
  photo_map: number;
  just_me: number;
  likes_enabled: number;
  comments_enabled: number;
  invite_only: number;
  reveal_mode: string;
  reveal_at: number | null;
  plan: Plan;
  logo: string | null;
};

export async function findOwnedEvent(env: Env, id: string, email: string): Promise<OwnedEvent | null> {
  return env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, extended, kit_line, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, welcome_signature, checklist_done, approval_required, flag_photos, photo_map, invite_only, just_me, likes_enabled, comments_enabled, reveal_mode, reveal_at, plan, logo FROM events WHERE id = ? AND host_email = ?`,
  )
    .bind(id, email)
    .first<OwnedEvent>();
}

export type HostEventListing = EventRow & { photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

export async function findHostEvents(env: Env, email: string): Promise<HostEventListing[]> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, created_at,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 1) AS photo_count,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 0) AS waiting_count,
      COALESCE(
        (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1),
        (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1)
      ) AS cover_id
    FROM events WHERE host_email = ? ORDER BY created_at DESC, id DESC`,
  )
    .bind(email)
    .all<HostEventListing>();
  return events.results;
}

export async function findSessionEmail(env: Env, tokenHash: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(tokenHash, Date.now())
    .first<Pick<SessionsRow, "email">>();
  return row?.email ?? null;
}

// Invite-only events never become an OpenEvent, so this finds only what the invite gate needs.
export async function findInviteOnlyEvent(env: Env, token: string): Promise<Pick<EventsRow, "id" | "host_email"> | null> {
  return env.DB.prepare("SELECT id, host_email FROM events WHERE share_token = ? AND invite_only = 1")
    .bind(token)
    .first<Pick<EventsRow, "id" | "host_email">>();
}

export async function findRevealColumns(env: Env, eventId: number): Promise<Pick<EventsRow, "reveal_mode" | "reveal_at"> | null> {
  return env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first<Pick<EventsRow, "reveal_mode" | "reveal_at">>();
}

export async function hasInvite(env: Env, eventId: number, inviteToken: string): Promise<boolean> {
  const invited = await env.DB.prepare("SELECT 1 AS ok FROM invites WHERE event_id = ? AND token = ?").bind(eventId, inviteToken).first();
  return invited !== null;
}

export async function countPasswordAttempts(env: Env, eventId: number, ip: string, since: number): Promise<number> {
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM password_attempts WHERE event_id = ? AND ip = ? AND attempted_at > ?")
    .bind(eventId, ip, since)
    .first<{ n: number }>();
  return recent!.n;
}

export async function recordPasswordAttempt(env: Env, eventId: number, ip: string): Promise<void> {
  await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, ?, ?)").bind(eventId, ip, Date.now()).run();
}
