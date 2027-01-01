import type { EventsRow, PhotosRow } from "../../core/db-rows.generated";
import { newShareToken, randomToken, ATTEMPT_WINDOW_MS, DAY_MS, EVENT_COLUMNS, EVENT_SITE_THEME, eventSiteOrigin, eventSiteTheme, expiryForNewDatesSql, FALLBACK_LIFETIME_MS, KEPT_FOR_DATE_SQL, type EventRow, type Plan } from "../../core/event";
import { EXTENSION_DAYS } from "../../core/kept-days";
import { originFor } from "../../core/site";
import { IS_PHOTO_SQL, PHOTO_TABLES } from "../../core/photos";
import { REVEALED_SQL, SHARED_SQL } from "../../core/reveal";
import { withSiteTheme } from "../../core/queries";
import { EARLIEST_MORNING_MS, isSummaryDue, LATEST_MORNING_MS } from "./summary-time";
import type { SiteTheme } from "../../core/theme";

// The column names date from when every event lived 90 days: 30 days before expiry was day 60.
// A free event, or one made before pricing, is kept for 30 days, so its warnings come later.
export const WARNINGS = [
  { daysBefore: 30, daysBeforeFree: 7, column: "warned_60_at" },
  { daysBefore: 10, daysBeforeFree: 2, column: "warned_80_at" },
] as const;

type Warning = (typeof WARNINGS)[number];

// Each run sends at most this many emails of each kind; the five-minute job sends the rest.
export const EMAILS_PER_RUN = 20;

type SentColumn =
  | { table: "digest_subscribers"; column: "last_sent_at" | "recap_sent_at" }
  | { table: "events"; column: "summary_sent_at" | Warning["column"] };

export const DIGEST_SENT: SentColumn = { table: "digest_subscribers", column: "last_sent_at" };
export const RECAP_SENT: SentColumn = { table: "digest_subscribers", column: "recap_sent_at" };
export const SUMMARY_SENT: SentColumn = { table: "events", column: "summary_sent_at" };

const DIGEST_MIN_GAP_MS = 20 * 60 * 60 * 1000;
const RECAP_DELAY_DAYS = 3;
const RECAP_THUMBS = 8;

type SiteThemeJson = { site_id: number | null; site_theme: string | null };
type Themed = { site_id: number | null; site_theme: SiteTheme | null };

export type Subscriber = Themed & { site_origin: string | null; id: number; email: string; token: string; last_sent_at: number; event_id: number; name: string; share_token: string; protected: number };
export type RecapSubscriber = Themed & { site_origin: string | null; id: number; email: string; token: string; event_id: number; name: string; share_token: string; protected: number };
export type ExpiringEvent = EventRow & Pick<EventsRow, "extended"> & { plan: Plan } & Themed;
export type SummaryEvent = EventRow & Themed & Pick<EventsRow, "created_at" | "time_zone"> & { photos: number; guests: number; waiting: number };

// Every table with an event_id column; deleting an event clears its rows in each.
export const EVENT_TABLES = ["photos", "albums", "digest_subscribers", "face_optins", "upload_failures", "invites", "guest_opens", "event_guests", "guestbook", "password_attempts", "payments", "pending_uploads", "push_subscriptions", "guest_push_subscriptions", "zip_links", "like_attempts"];

export async function extendLifetime(env: Env, id: number): Promise<void> {
  await env.DB.prepare(
    `UPDATE events SET expires_at = COALESCE(expires_at, created_at + ${FALLBACK_LIFETIME_MS}) + ${EXTENSION_DAYS * DAY_MS}, extended = 1, warned_60_at = NULL, warned_80_at = NULL
      WHERE id = ? AND extended = 0 AND plan <> 'free'`,
  )
    .bind(id)
    .run();
}

// Each night, moves the expiry out for events made before their date counted, never in. The warnings go out again before the new expiry.
export function keepForDate(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE events SET expires_at = ${KEPT_FOR_DATE_SQL}, warned_60_at = NULL, warned_80_at = NULL
      WHERE COALESCE(expires_at, created_at + ?) < ${KEPT_FOR_DATE_SQL}`,
  ).bind(FALLBACK_LIFETIME_MS);
}

// Moves the expiry with the event's dates. Run it before they are saved, because it does nothing when they stay the same.
export function keepForNewDates(env: Env, eventId: number, { date, endDate }: { date: string; endDate: string | null }): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE events SET expires_at = moved.expires_at, warned_60_at = NULL, warned_80_at = NULL
      FROM (SELECT ${expiryForNewDatesSql("?4")} AS expires_at FROM (SELECT plan, created_at, expires_at, extended, ?2 AS event_date, ?3 AS end_date FROM events WHERE id = ?1)) AS moved
      WHERE events.id = ?1 AND (events.event_date IS NOT ?2 OR events.end_date IS NOT ?3) AND events.expires_at IS NOT moved.expires_at`,
  ).bind(eventId, date, endDate, Date.now());
}

export async function downloadLink(env: Env, event: Pick<EventRow, "id" | "site_origin">): Promise<string> {
  const row = await env.DB.prepare("SELECT download_token FROM events WHERE id = ?").bind(event.id).first<Pick<EventsRow, "download_token">>();
  const token = row?.download_token ?? newShareToken();
  if (!row?.download_token) await env.DB.prepare("UPDATE events SET download_token = ? WHERE id = ? AND download_token IS NULL").bind(token, event.id).run();
  return `${originFor(event)}/download/${token}.zip`;
}

// False when the event already has as many subscribers as it may.
export async function addSubscriber(env: Env, eventId: number, email: string, guestId: string | null, max: number): Promise<boolean> {
  const now = Date.now();
  const [room] = await env.DB.batch([
    env.DB.prepare("SELECT 1 AS ok WHERE (SELECT COUNT(*) FROM digest_subscribers WHERE event_id = ?) < ?").bind(eventId, max),
    env.DB.prepare(
      `INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE (SELECT COUNT(*) FROM digest_subscribers WHERE event_id = ?1) < ?6 ON CONFLICT (event_id, email) DO NOTHING`,
    ).bind(eventId, email, guestId, randomToken().slice(0, 32), now, max),
  ]);
  return room?.results.length === 1;
}

export async function removeSubscriber(env: Env, token: string): Promise<void> {
  await env.DB.prepare("DELETE FROM digest_subscribers WHERE token = ?").bind(token).run();
}

// Moves a sent mark from one value to another only if nobody else moved it first, so two runs never send the same email.
export async function swapSentAt(env: Env, { table, column }: SentColumn, id: number, from: number | null, to: number | null): Promise<boolean> {
  const swapped = await env.DB.prepare(`UPDATE ${table} SET ${column} = ?1 WHERE id = ?2 AND ${column} IS ?3`).bind(to, id, from).run();
  return swapped.meta.changes === 1;
}

// Subscribers with new photos to hear about, longest without an email first, so a run that runs out of room starts the next one with those it missed.
// Due by dueBy; an event that has expired by now gets none, as the nightly run deletes it first.
export async function dueDigests(env: Env, now: number, dueBy = now): Promise<Subscriber[]> {
  const subs = await env.DB.prepare(
    `SELECT s.id, s.email, s.token, s.last_sent_at, s.event_id, e.name, e.share_token, ${eventSiteOrigin("e")}, e.site_id, ${eventSiteTheme("e")}, (e.password_hash IS NOT NULL OR e.invite_only = 1) AS protected
    FROM digest_subscribers s JOIN events e ON e.id = s.event_id WHERE s.last_sent_at <= ? AND ${REVEALED_SQL}
      AND COALESCE(e.expires_at, e.created_at + ${FALLBACK_LIFETIME_MS}) > ?
      AND EXISTS (SELECT 1 FROM photos p WHERE p.event_id = s.event_id AND ${SHARED_SQL} AND p.created_at > s.last_sent_at AND (p.guest_id IS NULL OR p.guest_id IS NOT s.guest_id))
    ORDER BY s.last_sent_at, s.id LIMIT ?`,
  )
    .bind(dueBy - DIGEST_MIN_GAP_MS, now, now, EMAILS_PER_RUN)
    .all<Omit<Subscriber, "site_theme"> & SiteThemeJson>();
  return subs.results.map(withSiteTheme);
}

// Newest first, leaving out the subscriber's own photos.
export async function photosSinceDigest(env: Env, sub: Subscriber): Promise<Pick<PhotosRow, "id">[]> {
  const fresh = await env.DB.prepare(
    `SELECT id FROM photos WHERE event_id = ?1 AND ${SHARED_SQL} AND created_at > ?2
        AND (guest_id IS NULL OR guest_id IS NOT (SELECT guest_id FROM digest_subscribers WHERE id = ?3))
      ORDER BY created_at DESC, rowid DESC`,
  )
    .bind(sub.event_id, sub.last_sent_at, sub.id)
    .all<Pick<PhotosRow, "id">>();
  return fresh.results;
}

// Only subscribers with a starred photo to show, so those with none never take a run's room.
export async function dueRecaps(env: Env, now: number, dueBy = now): Promise<RecapSubscriber[]> {
  const subs = await env.DB.prepare(
    `SELECT s.id, s.email, s.token, s.event_id, e.name, e.share_token, ${eventSiteOrigin("e")}, e.site_id, ${eventSiteTheme("e")}, (e.password_hash IS NOT NULL OR e.invite_only = 1) AS protected
    FROM digest_subscribers s JOIN events e ON e.id = s.event_id
    WHERE s.recap_sent_at IS NULL AND strftime('%s', COALESCE(e.end_date, e.event_date)) * 1000 + ? <= ?
      AND COALESCE(e.expires_at, e.created_at + ${FALLBACK_LIFETIME_MS}) > ? AND ${REVEALED_SQL}
      AND EXISTS (SELECT 1 FROM photos p WHERE p.event_id = s.event_id AND ${SHARED_SQL} AND p.starred_at IS NOT NULL)
    ORDER BY s.id LIMIT ?`,
  )
    .bind(RECAP_DELAY_DAYS * DAY_MS, dueBy, now, now, EMAILS_PER_RUN)
    .all<Omit<RecapSubscriber, "site_theme"> & SiteThemeJson>();
  return subs.results.map(withSiteTheme);
}

export async function starredPhotos(env: Env, eventId: number): Promise<Pick<PhotosRow, "id">[]> {
  const starred = await env.DB.prepare(
    `SELECT id FROM photos WHERE event_id = ? AND ${SHARED_SQL} AND starred_at IS NOT NULL ORDER BY starred_at DESC, rowid DESC LIMIT ?`,
  )
    .bind(eventId, RECAP_THUMBS)
    .all<Pick<PhotosRow, "id">>();
  return starred.results;
}

// Sent once, when isSummaryDue says so.
// Only guests are counted as they add photos, so the host's own photos have no row in event_guests. Events from before
// pricing may have guests who were never counted, so everyone who added a photo counts there.
export async function dueSummaries(env: Env, now: number, dueBy = now): Promise<SummaryEvent[]> {
  const candidates = await env.DB.prepare(
    `SELECT e.id, e.host_email, e.name, e.event_date, e.end_date, e.share_token, COALESCE(e.expires_at, e.created_at + ${FALLBACK_LIFETIME_MS}) AS expires_at, ${eventSiteOrigin("e")}, e.site_id, ${eventSiteTheme("e")},
      e.created_at, e.time_zone,
      COUNT(p.id) AS photos,
      COUNT(DISTINCT CASE WHEN e.plan = 'before_pricing' OR EXISTS (SELECT 1 FROM event_guests g WHERE g.event_id = e.id AND g.guest_id = p.guest_id)
        THEN COALESCE(p.guest_id, p.guest_name) END) AS guests,
      COALESCE(SUM(p.approved = 0), 0) AS waiting
    FROM events e JOIN photos p ON p.event_id = e.id AND ${IS_PHOTO_SQL}
    WHERE e.summary_sent_at IS NULL
      AND strftime('%s', COALESCE(e.end_date, e.event_date)) * 1000 + ?1 <= ?3
      AND e.created_at < strftime('%s', COALESCE(e.end_date, e.event_date)) * 1000 + ?2
      AND COALESCE(e.expires_at, e.created_at + ${FALLBACK_LIFETIME_MS}) > ?3
    GROUP BY e.id ORDER BY e.id`,
  )
    .bind(EARLIEST_MORNING_MS, LATEST_MORNING_MS, now)
    .all<Omit<SummaryEvent, "site_theme"> & SiteThemeJson>();
  const due = candidates.results.filter((event) => isSummaryDue(event, now, dueBy));
  return due.slice(0, EMAILS_PER_RUN).map(withSiteTheme);
}

export async function expiredEventIds(env: Env, now: number): Promise<number[]> {
  const expired = await env.DB.prepare("SELECT id FROM events WHERE COALESCE(expires_at, created_at + ?) <= ?")
    .bind(FALLBACK_LIFETIME_MS, now)
    .all<Pick<EventsRow, "id">>();
  return expired.results.map(({ id }) => id);
}

export async function deleteEvent(env: Env, id: number): Promise<void> {
  const prefix = `events/${id}/`;
  let page: R2Objects | null = null;
  do {
    page = await env.PHOTOS.list(page?.truncated ? { prefix, cursor: page.cursor } : { prefix });
    if (page.objects.length > 0) await env.PHOTOS.delete(page.objects.map((o) => o.key));
  } while (page.truncated);
  const statements = [
    ...PHOTO_TABLES.map((table) => `DELETE FROM ${table} WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)`),
    ...EVENT_TABLES.map((table) => `DELETE FROM ${table} WHERE event_id = ?`),
    "DELETE FROM events WHERE id = ?",
  ];
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql).bind(id)));
}

// Old password tries, sign-in tries, sessions, zip links and sign-in links.
export async function deleteStaleAccess(env: Env, now: number): Promise<void> {
  await env.DB.prepare("DELETE FROM password_attempts WHERE attempted_at <= ?").bind(now - ATTEMPT_WINDOW_MS).run();
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempted_at <= ?").bind(now - 60 * 60 * 1000).run();
  await env.DB.prepare("DELETE FROM login_code_attempts WHERE attempted_at <= ?").bind(now - 60 * 60 * 1000).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare("DELETE FROM zip_links WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare("DELETE FROM login_tokens WHERE expires_at <= ?").bind(now - DAY_MS).run();
}

export function warningSent({ column }: Warning): SentColumn {
  return { table: "events", column };
}

// A warning the email provider refused is tried again this long after each failure, so a few tries fall within the hour.
// After the last, it waits for the next nightly run, where the count starts again.
export const WARNING_RETRY_GAPS_MS = [5 * 60 * 1000, 15 * 60 * 1000, 30 * 60 * 1000];

const WARNING_RETRY_AT_SQL = `warning_failed_at + CASE warning_failures ${WARNING_RETRY_GAPS_MS.map((gap, i) => `WHEN ${i + 1} THEN ${gap}`).join(" ")} END`;

export type WarningRun = "nightly" | "catch-up";

// The nightly run tries every due warning. The five-minute catch-up waits out the gap after a failure;
// failures from before the last nightly run (dueBy) don't count, so each night starts a fresh set of tries.
export async function dueWarnings(env: Env, { daysBefore, daysBeforeFree, column }: Warning, run: WarningRun, now: number, dueBy = now): Promise<ExpiringEvent[]> {
  const due = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, extended, plan, ${EVENT_SITE_THEME} FROM events WHERE ${column} IS NULL AND COALESCE(expires_at, created_at + ${FALLBACK_LIFETIME_MS}) - (CASE WHEN plan IN ('free', 'before_pricing') THEN ?6 ELSE ?1 END) <= ?2 AND COALESCE(expires_at, created_at + ${FALLBACK_LIFETIME_MS}) > ?3
      AND (?5 = 'nightly' OR warning_failed_at IS NULL OR warning_failed_at < ?2 OR ${WARNING_RETRY_AT_SQL} <= ?3)
      ORDER BY id LIMIT ?4`,
  )
    .bind(daysBefore * DAY_MS, dueBy, now, EMAILS_PER_RUN, run, daysBeforeFree * DAY_MS)
    .all<Omit<ExpiringEvent, "site_theme"> & SiteThemeJson>();
  return due.results.map(withSiteTheme);
}

export async function recordWarningFailure(env: Env, id: number, run: WarningRun, now: number, dueBy: number): Promise<void> {
  await env.DB.prepare(
    `UPDATE events SET warning_failed_at = ?2,
        warning_failures = CASE WHEN ?4 = 'nightly' OR warning_failed_at IS NULL OR warning_failed_at < ?3 THEN 1 ELSE warning_failures + 1 END
      WHERE id = ?1`,
  )
    .bind(id, now, dueBy, run)
    .run();
}

// The time the last nightly run had deleted expired events and moved expiries out; the five-minute job sends only what was due then.
export async function recordNightlyCleanup(env: Env, now: number): Promise<void> {
  await env.DB.prepare("INSERT INTO job_runs (name, finished_at) VALUES ('nightly cleanup', ?) ON CONFLICT (name) DO UPDATE SET finished_at = excluded.finished_at")
    .bind(now)
    .run();
}

export async function nightlyCleanupAt(env: Env): Promise<number | null> {
  const finishedAt = await env.DB.prepare("SELECT finished_at FROM job_runs WHERE name = 'nightly cleanup'").first("finished_at");
  return typeof finishedAt === "number" ? finishedAt : null;
}

export async function recordNightlyFinished(env: Env, now: number): Promise<void> {
  await env.DB.prepare("INSERT INTO job_runs (name, finished_at) VALUES ('nightly', ?) ON CONFLICT (name) DO UPDATE SET finished_at = excluded.finished_at")
    .bind(now)
    .run();
}

export async function nightlyFinishedAt(env: Env): Promise<number | null> {
  const finishedAt = await env.DB.prepare("SELECT finished_at FROM job_runs WHERE name = 'nightly'").first("finished_at");
  return typeof finishedAt === "number" ? finishedAt : null;
}
