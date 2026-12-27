import { MOVABLE_PHOTOS, photosUpToSql, TRY_OUT_PHOTOS } from "./event-start";
import { EVENT_COLUMNS, EVENT_SITE_ORIGIN, EVENT_SITE_THEME, INVITE_COOKIE, getCookie, guestId, type EventRow, type Plan } from "./event";
import type { EventsRow, SessionsRow } from "./db-rows.generated";
import { dropEarlyFile, startEarlyFile } from "./early-files/queries";
import { rememberGuestIdSecret } from "./guest-id";
import { rememberEvent, seenEvent, type EarlyStart } from "./early-reads";
import { IS_PHOTO_SQL } from "./photos";
import { parseThemeJson, type SiteTheme, type Theme } from "./theme";

const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

declare const OPEN: unique symbol;

// Only this file builds an OpenEvent, so a handler holding one got it through the event link.
export type OpenEvent = EventRow & { readonly [OPEN]: true; reveal_mode: string; reveal_at: number | null; just_me: number; approval_required: number; flag_photos: number; photo_map: number; likes_enabled: number; comments_enabled: number; photos_so_far: number | null; plan: Plan; site_theme: SiteTheme | null };

type OpenEventRow = Omit<OpenEvent, "site_theme"> & { site_theme: string | null };

// URL already lowercases the hostname. A fully qualified name ends in a dot, which names the same host.
export function requestHostname(request: Request): string {
  return new URL(request.url).hostname.replace(/\.$/, "");
}
const VISITED_PATH = /^\/e\/([0-9a-f]{32})(?:\/photos\/([0-9a-f-]{36})(?:\/(thumb|display)$)?)?(?:\/|$)/;

export type PreloadedPhoto = { approved: number; held: number; guest_id: string | null; content_type: string; awaiting_original: number; is_co_uploader: number };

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

type Visitor = { hostname: string; gid: string | null; inviteToken: string | null; photoId: string | null };

// The event a guest's link leads to and what each gate in front of it needs, all read in one round trip.
// Only the first findEvent takes it, so a later one in the same request reads the event as it is by then.
type Visit = { token: string; placement: EventPlacement | null; live: OpenEvent | null; wasTaken: boolean; locked: LockedEvent | null; inviteOnly: InviteGateEvent | null; photo: PreloadedPhoto | null; photoId: string | null };

type VisitRow = OpenEventRow & {
  request_site_id: number | null;
  is_invite_only: number;
  is_invited: number;
  password_hash: string | null;
  password_salt: string | null;
  password_version: number;
  photo: string | null;
  guest_id_secret: string | null;
};

const NOBODY: Visitor = { hostname: "", gid: null, inviteToken: null, photoId: null };
const VISITS = new WeakMap<object, Visit>();

async function loadVisit(env: Env, token: string, { hostname, gid, inviteToken, photoId }: Visitor): Promise<Visit> {
  // Without a guest id there is no co-uploader to look for.
  const isCoUploader = gid ? "EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?4)" : "0";
  const row = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, reveal_mode, reveal_at, just_me, approval_required, flag_photos, photo_map, likes_enabled, comments_enabled, plan, ${EVENT_SITE_THEME}, CASE WHEN event_date > ?6 THEN ${photosUpToSql(TRY_OUT_PHOTOS)} END AS photos_so_far,
       (SELECT site_id FROM site_hostnames WHERE hostname = ?2) AS request_site_id, invite_only AS is_invite_only, password_hash, password_salt, password_version,
       invite_only = 1 AND EXISTS (SELECT 1 FROM invites WHERE event_id = events.id AND token = ?3) AS is_invited,
       (SELECT json_object('approved', approved, 'held', held, 'guest_id', guest_id, 'content_type', content_type, 'awaiting_original', awaiting_original,
          'is_co_uploader', ${isCoUploader}) FROM photos WHERE photos.id = ?5 AND photos.event_id = events.id AND ${IS_PHOTO_SQL}) AS photo,
       (SELECT secret FROM signing_keys WHERE name = 'guest_id') AS guest_id_secret
     FROM events WHERE share_token = ?1`,
  )
    .bind(token, hostname, inviteToken, gid, photoId, new Date().toISOString().slice(0, 10))
    .first<VisitRow>();
  if (!row) return { token, placement: null, live: null, locked: null, inviteOnly: null, photo: null, photoId, wasTaken: false };
  const { request_site_id, is_invite_only, is_invited, password_hash, password_salt, password_version, photo, guest_id_secret, ...columns } = row;
  if (guest_id_secret) rememberGuestIdSecret(guest_id_secret);
  const event = withSiteTheme(columns);
  const isLive = event.expires_at > Date.now();
  return {
    token,
    placement: { event, requestSiteId: request_site_id },
    live: isLive ? event : null,
    // Locked whenever there is a hash, so a missing salt can never open the event.
    locked: isLive && password_hash !== null ? { ...event, password_hash, password_salt: password_salt ?? "", password_version } : null,
    inviteOnly: is_invite_only === 1 ? { ...event, is_invited: is_invited === 1 } : null,
    photo: photo === null ? null : JSON.parse(photo),
    photoId,
    wasTaken: false,
  };
}

// Returns the env to use for the rest of the request, which remembers the visit.
export async function preloadOpenEvent(env: Env, request: Request, pathname: string, earlyStarts: EarlyStart[] = []): Promise<Env> {
  if (VISITS.has(env)) return env;
  const match = VISITED_PATH.exec(pathname);
  if (!match) return env;
  const token = match[1]!;
  const requestEnv: Env = Object.create(env);
  const visitor = { hostname: requestHostname(request), gid: guestId(request, token), inviteToken: getCookie(request, INVITE_COOKIE), photoId: match[2] ?? null };
  const [, , photoId, kind] = match;
  const seen = request.method === "GET" ? seenEvent(token) : undefined;
  if (seen && photoId && kind) startEarlyFile(requestEnv, token, photoId, kind, request.headers);
  if (seen) earlyStarts.find(({ path }) => pathname === `/e/${token}${path}`)?.start(request, requestEnv, seen);
  const visit = await loadVisit(env, token, visitor).catch((err: unknown) => {
    void dropEarlyFile(requestEnv);
    throw err;
  });
  if (visit.live) rememberEvent(token, visit.live);
  VISITS.set(requestEnv, visit);
  return requestEnv;
}

async function visitOf(env: Env, token: string): Promise<Visit> {
  const visit = VISITS.get(env);
  return visit?.token === token ? visit : loadVisit(env, token, NOBODY);
}

// The photo in the request's address, read with its event. Null when it isn't in that event, undefined when it wasn't read or was taken already.
export function takePreloadedPhoto(env: Env, id: string): PreloadedPhoto | null | undefined {
  const visit = VISITS.get(env);
  if (visit?.photoId !== id) return undefined;
  visit.photoId = null;
  return visit.photo;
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

const EVENT_OF_TOKEN: Record<Exclude<EventTokenKind, "share">, string> = {
  invite: "id = (SELECT event_id FROM invites WHERE token = ?2)",
  download: "download_token = ?2",
  unsubscribe: "id = (SELECT event_id FROM digest_subscribers WHERE token = ?2)",
};

// The event a token leads to, live or not, with the site id of the request's hostname (null when it has none).
export async function findEventPlacement(env: Env, hostname: string, kind: EventTokenKind, token: string): Promise<EventPlacement | null> {
  if (kind === "share") return (await visitOf(env, token)).placement;
  const placement = env.DB.prepare(`SELECT id, host_email, site_id, ${EVENT_SITE_ORIGIN}, (SELECT site_id FROM site_hostnames WHERE hostname = ?1) AS request_site_id FROM events WHERE ${EVENT_OF_TOKEN[kind]}`);
  return parsePlacement(await placement.bind(hostname, token).first());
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
  const visit = VISITS.get(env);
  if (visit?.token !== token || visit.wasTaken) return false;
  return visit.live !== null && visit.locked === null && visit.inviteOnly === null;
}

export async function findEvent(token: string, env: Env): Promise<OpenEvent | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const preloaded = await visitOf(env, token);
  const visit = preloaded.wasTaken ? await loadVisit(env, token, NOBODY) : preloaded;
  visit.wasTaken = true;
  return visit.live;
}

export type LockedEvent = EventRow & { password_hash: string; password_salt: string; password_version: number; site_theme: SiteTheme | null };

export async function findLockedEvent(token: string, env: Env): Promise<LockedEvent | null> {
  return (await visitOf(env, token)).locked;
}

declare const OWNED: unique symbol;

// Only ownedEvent in host-session.ts asks for one, so handlers that take an OwnedEvent never check ownership again.
export type OwnedEvent = EventRow & {
  photos_so_far: number;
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
  signed_in_email: string;
  site_theme: SiteTheme | null;
};

export type HostSession = Pick<SessionsRow, "email" | "expires_at">;

export type SignedInHost = { session: HostSession; event: OwnedEvent | null };

type SignedInHostRow = Omit<OwnedEvent, "site_theme" | "id"> & { site_theme: string | null; id: number | null; session_expires_at: number };

// The session and the event in one round trip. Null when nobody is signed in, and a null event when it isn't theirs.
// A personal event belongs to its creator. A company event belongs to the company, so only its current members match.
export async function findSignedInHost(env: Env, tokenHash: string, eventId: string): Promise<SignedInHost | null> {
  const row = await env.DB.prepare(
    `WITH session AS (SELECT email AS signed_in_email, expires_at AS session_expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?)
     SELECT ${EVENT_COLUMNS}, extended, kit_line, faces_enabled, password_hash IS NOT NULL AS protected, (SELECT id FROM photos WHERE id = events.cover_photo_id AND ${IS_PHOTO_SQL}) AS cover_photo_id, welcome_note, welcome_signature, checklist_done, approval_required, flag_photos, photo_map, invite_only, just_me, likes_enabled, comments_enabled, reveal_mode, reveal_at, ${photosUpToSql(MOVABLE_PHOTOS)} AS photos_so_far, plan, signed_in_email, session_expires_at, ${EVENT_SITE_THEME}
     FROM session LEFT JOIN events ON events.id = ? AND (site_id IS NULL AND host_email = signed_in_email OR site_id IN (SELECT site_id FROM site_members WHERE email = signed_in_email))`,
  )
    .bind(tokenHash, Date.now(), eventId)
    .first<SignedInHostRow>();
  if (!row) return null;
  const { id, session_expires_at, ...rest } = row;
  return { session: { email: row.signed_in_email, expires_at: session_expires_at }, event: id === null ? null : withSiteTheme({ ...rest, id }) };
}

export async function isSiteMember(env: Env, siteId: number, email: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS member FROM site_members WHERE site_id = ? AND email = ?").bind(siteId, email).first();
  return row !== null;
}

export type HostEventListing = EventRow & { plan: Plan; photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

const SIGNED_IN = "SELECT email FROM sessions WHERE token_hash = ?1 AND expires_at > ?2";

export async function findHostEvents(env: Env, tokenHash: string): Promise<HostEventListing[]> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, plan, created_at,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 1 AND ${IS_PHOTO_SQL}) AS photo_count,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 0 AND ${IS_PHOTO_SQL}) AS waiting_count,
      COALESCE(
        (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND ${IS_PHOTO_SQL}),
        (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 AND ${IS_PHOTO_SQL} ORDER BY created_at DESC, rowid DESC LIMIT 1)
      ) AS cover_id
    FROM events WHERE site_id IS NULL AND host_email = (${SIGNED_IN}) OR site_id IN (SELECT site_id FROM site_members WHERE email = (${SIGNED_IN})) ORDER BY created_at DESC, id DESC`,
  ).bind(tokenHash, Date.now()).all<HostEventListing>();
  return events.results;
}

export async function findSession(env: Env, tokenHash: string): Promise<HostSession | null> {
  return env.DB.prepare("SELECT email, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?").bind(tokenHash, Date.now()).first<HostSession>();
}

// False when the session was signed out or already extended meanwhile.
export async function extendSession(env: Env, tokenHash: string, now: number, dueBefore: number, expiresAt: number): Promise<boolean> {
  const row = await env.DB.prepare("UPDATE sessions SET expires_at = ?1 WHERE token_hash = ?2 AND expires_at > ?3 AND expires_at < ?4 RETURNING 1 AS extended")
    .bind(expiresAt, tokenHash, now, dueBefore)
    .first();
  return row !== null;
}

// What the invite gate and its screen need, and whether the visitor's cookie holds an invite.
export type InviteGateEvent = Pick<EventRow, "id" | "host_email" | "site_id" | "site_origin"> & { site_theme: SiteTheme | null; is_invited: boolean };

export async function findInviteOnlyEvent(env: Env, token: string): Promise<InviteGateEvent | null> {
  return (await visitOf(env, token)).inviteOnly;
}

export async function findRevealColumns(env: Env, eventId: number): Promise<Pick<EventsRow, "reveal_mode" | "reveal_at"> | null> {
  return env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first<Pick<EventsRow, "reveal_mode" | "reveal_at">>();
}

// The emailed zip link and any zip links still open stop working, for when the host changes who can reach the event.
export function endDownloadLinks(env: Env, eventId: number): D1PreparedStatement[] {
  return [env.DB.prepare("UPDATE events SET download_token = NULL WHERE id = ?").bind(eventId), env.DB.prepare("DELETE FROM zip_links WHERE event_id = ?").bind(eventId)];
}

// Counts an attempt before its password is checked, so guesses sent together can't pass either limit. Null when none are left.
export async function claimPasswordAttempt(env: Env, eventId: number, ip: string, since: number, limits: { perAddress: number; perEvent: number }): Promise<number | null> {
  const id = await env.DB.prepare(
    `INSERT INTO password_attempts (event_id, ip, attempted_at) SELECT ?1, ?2, ?3
     WHERE (SELECT COUNT(*) FROM password_attempts WHERE event_id = ?1 AND ip = ?2 AND attempted_at > ?4) < ?5
       AND (SELECT COUNT(*) FROM password_attempts WHERE event_id = ?1 AND attempted_at > ?4) < ?6
     RETURNING rowid AS id`,
  ).bind(eventId, ip, Date.now(), since, limits.perAddress, limits.perEvent).first("id");
  return typeof id === "number" ? id : null;
}

export async function releasePasswordAttempt(env: Env, id: number): Promise<void> {
  await env.DB.prepare("DELETE FROM password_attempts WHERE rowid = ?").bind(id).run();
}
