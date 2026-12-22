import { EVENT_COLUMNS, EVENT_LIVE, EVENT_SITE_THEME, guestId, type EventRow, type Plan } from "./event";
import type { EventsRow, SessionsRow } from "./db-rows.generated";
import { parseThemeJson, type SiteTheme, type Theme } from "./theme";

const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

declare const OPEN: unique symbol;

// Only this file builds an OpenEvent, so a handler holding one got it through the event link.
export type OpenEvent = EventRow & { readonly [OPEN]: true; reveal_mode: string; reveal_at: number | null; just_me: number; approval_required: number; flag_photos: number; photo_map: number; likes_enabled: number; comments_enabled: number; plan: Plan; site_theme: SiteTheme | null };

type OpenEventRow = Omit<OpenEvent, "site_theme"> & { site_theme: string | null };

// Open events found by preloadOpenEvent, per request env, so the gates and findEvent share one query.
// The map is empty when the preload found no open event, so a second preload of the same request env costs nothing.
const PRELOADED = new WeakMap<object, Map<string, OpenEvent>>();
// The site id of the request's hostname, looked up in the same query as the preloaded event.
const PRELOADED_REQUEST_SITE_IDS = new WeakMap<object, number | null>();
const REQUEST_SITE_ID = "(SELECT site_id FROM site_hostnames WHERE hostname = ?) AS request_site_id";

// URL already lowercases the hostname. A fully qualified name ends in a dot, which names the same host.
export function requestHostname(request: Request): string {
  return new URL(request.url).hostname.replace(/\.$/, "");
}
type RequestSiteRow = { request_site_id: number | null };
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

// The setup script refuses a theme that doesn't parse, so one that fails here was saved before a stricter parser.
export function siteTheme(siteId: number | null, json: string | null): SiteTheme | null {
  if (siteId === null || json === null) return null;
  const parsed = parseThemeJson(json);
  if (parsed.ok) return { siteId, theme: parsed.theme };
  console.error(`Site ${siteId}'s live theme does not parse, so its events show the app's own look: ${parsed.errors.join(" ")}`);
  return null;
}

export function withSiteTheme<T extends { site_id: number | null; site_theme: string | null }>(row: T): Omit<T, "site_theme"> & { site_theme: SiteTheme | null } {
  return { ...row, site_theme: siteTheme(row.site_id, row.site_theme) };
}

function preloadedEnv(env: Env, token: string, row: (OpenEventRow & RequestSiteRow) | null): Env {
  const requestEnv: Env = Object.create(env);
  if (!row) {
    PRELOADED.set(requestEnv, new Map());
    return requestEnv;
  }
  const { request_site_id, ...event } = row;
  PRELOADED.set(requestEnv, new Map([[token, withSiteTheme(event)]]));
  PRELOADED_REQUEST_SITE_IDS.set(requestEnv, request_site_id);
  return requestEnv;
}

type PhotoJoinRow = OpenEventRow & RequestSiteRow & {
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
  const hostname = requestHostname(request);
  // Without a guest id there is no co-uploader to look for.
  const coUploaderFlag = gid
    ? "EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?) AS photo_is_co_uploader"
    : "0 AS photo_is_co_uploader";
  const row = await env.DB.prepare(
    `WITH open_event AS (
       SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan, ${EVENT_SITE_THEME} FROM events
       WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL
     )
     SELECT open_event.*, ${REQUEST_SITE_ID}, photos.approved AS photo_approved, photos.held AS photo_held, photos.guest_id AS photo_guest_id, photos.content_type AS photo_content_type, photos.awaiting_original AS photo_awaiting_original,
       ${coUploaderFlag}
     FROM open_event LEFT JOIN photos ON photos.event_id = open_event.id AND photos.id = ?`,
  )
    .bind(...(gid ? [token, Date.now(), hostname, gid, photoId] : [token, Date.now(), hostname, photoId]))
    .first<PhotoJoinRow>();
  if (!row) return preloadedEnv(env, token, null);
  const { photo_approved, photo_held, photo_guest_id, photo_content_type, photo_awaiting_original, photo_is_co_uploader, ...event } = row;
  const photo =
    photo_content_type === null
      ? null
      : { approved: photo_approved!, held: photo_held!, guest_id: photo_guest_id, content_type: photo_content_type, awaiting_original: photo_awaiting_original ?? 0, is_co_uploader: photo_is_co_uploader! };
  const requestEnv = preloadedEnv(env, token, event);
  PRELOADED_PHOTOS.set(requestEnv, new Map([[photoId, photo]]));
  return requestEnv;
}

// Looks up an event that is live, not invite-only and has no password. Returns the env to use for the rest of the request.
export async function preloadOpenEvent(env: Env, request: Request, pathname: string): Promise<Env> {
  if (PRELOADED.has(env)) return env;
  const fileMatch = PHOTO_FILE_PRELOAD_PATTERN.exec(pathname);
  if (fileMatch) return preloadOpenPhotoFile(env, request, fileMatch[1]!, fileMatch[2]!);
  const match = EVENT_PATH_TOKEN_PATTERN.exec(pathname);
  if (!match) return env;
  const token = match[1]!;
  const event = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan, ${EVENT_SITE_THEME}, ${REQUEST_SITE_ID} FROM events WHERE share_token = ? AND ${EVENT_LIVE} AND invite_only = 0 AND password_hash IS NULL`,
  )
    .bind(requestHostname(request), token, Date.now())
    .first<OpenEventRow & RequestSiteRow>();
  return preloadedEnv(env, token, event);
}

export type EventTokenKind = "share" | "invite" | "download" | "unsubscribe";

export type PlacedEvent = Pick<EventRow, "id" | "host_email" | "site_id" | "site_origin">;
export type EventPlacement = { event: PlacedEvent; requestSiteId: number | null };

function parsePlacement(row: Record<string, unknown> | null): EventPlacement | null {
  if (!row) return null;
  const { id, host_email: hostEmail, site_id, site_origin, request_site_id } = row;
  const hasEventTypes = typeof id === "number" && typeof hostEmail === "string";
  const hasSiteTypes = (site_id === null || typeof site_id === "number") && (site_origin === null || typeof site_origin === "string");
  const hasRequestSiteType = request_site_id === null || typeof request_site_id === "number";
  if (!hasEventTypes || !hasSiteTypes || !hasRequestSiteType) throw new Error("An event's site has a column of the wrong type");
  return { event: { id, host_email: hostEmail, site_id, site_origin }, requestSiteId: request_site_id };
}

function placementStatement(env: Env, kind: EventTokenKind): D1PreparedStatement {
  if (kind === "share") {
    return env.DB.prepare(
      "SELECT id, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, (SELECT site_id FROM site_hostnames WHERE hostname = ?1) AS request_site_id FROM events WHERE share_token = ?2",
    );
  }
  if (kind === "invite") {
    return env.DB.prepare(
      "SELECT id, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, (SELECT site_id FROM site_hostnames WHERE hostname = ?1) AS request_site_id FROM events WHERE id = (SELECT event_id FROM invites WHERE token = ?2)",
    );
  }
  if (kind === "download") {
    return env.DB.prepare(
      "SELECT id, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, (SELECT site_id FROM site_hostnames WHERE hostname = ?1) AS request_site_id FROM events WHERE download_token = ?2",
    );
  }
  return env.DB.prepare(
    "SELECT id, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, (SELECT site_id FROM site_hostnames WHERE hostname = ?1) AS request_site_id FROM events WHERE id = (SELECT event_id FROM digest_subscribers WHERE token = ?2)",
  );
}

// The event a token leads to, live or not, with the site id of the request's hostname (null when it has none).
export async function findEventPlacement(env: Env, hostname: string, kind: EventTokenKind, token: string): Promise<EventPlacement | null> {
  const preloaded = kind === "share" ? PRELOADED.get(env)?.get(token) : undefined;
  if (preloaded) return { event: preloaded, requestSiteId: PRELOADED_REQUEST_SITE_IDS.get(env) ?? null };
  return parsePlacement(await placementStatement(env, kind).bind(hostname, token).first());
}

export type CompanySite = { id: number; name: string; theme: Theme | null };

// A company's site with its live theme, which its own pages wear whether or not any of its events is paid.
export async function findCompanySite(env: Env, hostname: string): Promise<CompanySite | null> {
  const row = await env.DB.prepare("SELECT sites.id, sites.name, (SELECT theme FROM site_themes WHERE site_themes.site_id = sites.id ORDER BY version DESC LIMIT 1) AS theme FROM site_hostnames JOIN sites ON sites.id = site_hostnames.site_id WHERE site_hostnames.hostname = ?").bind(hostname).first();
  if (!row) return null;
  const { id, name, theme } = row;
  const hasTypes = typeof id === "number" && typeof name === "string" && (theme === null || typeof theme === "string");
  if (!hasTypes) throw new Error("A company's site has a column of the wrong type");
  return { id, name, theme: siteTheme(id, theme)?.theme ?? null };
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
  const row = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan, ${EVENT_SITE_THEME} FROM events WHERE share_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<OpenEventRow>();
  return row ? withSiteTheme(row) : null;
}

export type LockedEvent = EventRow & { password_hash: string; password_salt: string; password_version: number; site_theme: SiteTheme | null };

export async function findLockedEvent(token: string, env: Env): Promise<LockedEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const sql = `SELECT ${EVENT_COLUMNS}, password_hash, password_salt, password_version, ${EVENT_SITE_THEME} FROM events WHERE share_token = ? AND password_hash IS NOT NULL AND ${EVENT_LIVE}`;
  const row = await env.DB.prepare(sql).bind(token, Date.now()).first<Omit<LockedEvent, "site_theme"> & { site_theme: string | null }>();
  return row ? { ...row, site_theme: siteTheme(row.site_id, row.site_theme) } : null;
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
  signed_in_email: string;
  site_theme: SiteTheme | null;
};

const MEMBER_SITES = "SELECT site_id FROM site_members WHERE email = ?";

// A personal event belongs to its creator. A company event belongs to the company, so only its current members match.
export async function findOwnedEvent(env: Env, id: string, email: string): Promise<OwnedEvent | null> {
  const row = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, extended, kit_line, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, welcome_signature, checklist_done, approval_required, flag_photos, photo_map, invite_only, just_me, likes_enabled, comments_enabled, reveal_mode, reveal_at, plan, logo, ? AS signed_in_email, ${EVENT_SITE_THEME} FROM events WHERE id = ? AND (site_id IS NULL AND host_email = ? OR site_id IN (${MEMBER_SITES}))`,
  )
    .bind(email, id, email, email)
    .first<Omit<OwnedEvent, "site_theme"> & { site_theme: string | null }>();
  return row ? withSiteTheme(row) : null;
}

export async function isSiteMember(env: Env, siteId: number, email: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS member FROM site_members WHERE site_id = ? AND email = ?").bind(siteId, email).first();
  return row !== null;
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
    FROM events WHERE site_id IS NULL AND host_email = ? OR site_id IN (${MEMBER_SITES}) ORDER BY created_at DESC, id DESC`,
  )
    .bind(email, email)
    .all<HostEventListing>();
  return events.results;
}

export async function findSessionEmail(env: Env, tokenHash: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(tokenHash, Date.now())
    .first<Pick<SessionsRow, "email">>();
  return row?.email ?? null;
}

// Invite-only events never become an OpenEvent, so this finds only what the invite gate and its screen need.
export type InviteGateEvent = Pick<EventRow, "id" | "host_email" | "site_id" | "site_origin"> & { site_theme: SiteTheme | null };
export async function findInviteOnlyEvent(env: Env, token: string): Promise<InviteGateEvent | null> {
  const row = await env.DB.prepare("SELECT id, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, CASE WHEN events.plan = 'free' OR events.site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = events.site_id ORDER BY version DESC LIMIT 1) END AS site_theme FROM events WHERE share_token = ? AND invite_only = 1")
    .bind(token).first<Omit<InviteGateEvent, "site_theme"> & { site_theme: string | null }>();
  return row ? { ...row, site_theme: siteTheme(row.site_id, row.site_theme) } : null;
}

export async function findRevealColumns(env: Env, eventId: number): Promise<Pick<EventsRow, "reveal_mode" | "reveal_at"> | null> {
  return env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first<Pick<EventsRow, "reveal_mode" | "reveal_at">>();
}

export async function hasInvite(env: Env, eventId: number, inviteToken: string): Promise<boolean> {
  const invited = await env.DB.prepare("SELECT 1 AS ok FROM invites WHERE event_id = ? AND token = ?").bind(eventId, inviteToken).first();
  return invited !== null;
}

// Counts an attempt before its password is checked, so guesses sent together can't pass the limit. Null when none are left.
export async function claimPasswordAttempt(env: Env, eventId: number, ip: string, since: number, limit: number): Promise<number | null> {
  const id = await env.DB.prepare(
    `INSERT INTO password_attempts (event_id, ip, attempted_at) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM password_attempts WHERE event_id = ?1 AND ip = ?2 AND attempted_at > ?4) < ?5 RETURNING rowid AS id`,
  ).bind(eventId, ip, Date.now(), since, limit).first("id");
  return typeof id === "number" ? id : null;
}

export async function releasePasswordAttempt(env: Env, id: number): Promise<void> {
  await env.DB.prepare("DELETE FROM password_attempts WHERE rowid = ?").bind(id).run();
}
