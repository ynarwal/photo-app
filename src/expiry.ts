import { newShareToken } from "./access";
import { EMAIL_PATTERN, FROM_ADDRESS, randomToken, sessionEmail } from "./auth";
import { emailHtml } from "./email";
import { SHARE_ORIGIN, badRequest, formatCount, formatEventDate, html, notFound, photoCount } from "./html";
import { renderAuthPage } from "./layout";
import { REVEALED_SQL } from "./reveal";

export type EventRow = { id: number; host_email: string; name: string; event_date: string; share_token: string; expires_at: number; wrapper: string };

export const DAY_MS = 24 * 60 * 60 * 1000;
export const EVENT_LIFETIME_MS = 90 * DAY_MS;
export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
export const EXPIRY_WARNING_DAYS = 14;
export const EVENT_LIVE = `COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) > ?`;

// Rows created by code from before the expiry migration have no expires_at.
export const EVENT_COLUMNS = `id, host_email, name, event_date, share_token, wrapper, COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) AS expires_at`;

export const EXTEND_PATH_PATTERN = /^\/host\/events\/(\d+)\/extend$/;
export const DIGEST_PATH_PATTERN = /^\/e\/([^/]+)\/digest$/;
export const UNSUBSCRIBE_PATH_PATTERN = /^\/unsubscribe\/([0-9a-f]{32})$/;

const WARNINGS = [
  { days: 60, column: "warned_60_at" },
  { days: 80, column: "warned_80_at" },
] as const;

const DIGEST_MAX_SUBSCRIBERS = 200;
const DIGEST_MIN_GAP_MS = 20 * 60 * 60 * 1000;
const DIGEST_THUMBS = 4;
const RECAP_DELAY_DAYS = 3;
const RECAP_THUMBS = 8;

// Whole UTC calendar days to expiry, so "today" and "tomorrow" fall on the right days.
function calendarDaysLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.floor(expiresAt / DAY_MS) - Math.floor(now / DAY_MS));
}

export function daysLeft(expiresAt: number, now = Date.now()): { text: string; soon: boolean } {
  const days = calendarDaysLeft(expiresAt, now);
  return { text: `${days} ${days === 1 ? "day" : "days"} left`, soon: expiresAt - now <= EXPIRY_WARNING_DAYS * DAY_MS };
}

// HTML: "Expires in 90 days", wrapped in a warning span under 14 days.
export function formatExpiry(expiresAt: number, now = Date.now()): string {
  const days = calendarDaysLeft(expiresAt, now);
  const text = days === 0 ? "Expires today" : days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
  return days < EXPIRY_WARNING_DAYS ? `<span class="warn">${text}</span>` : text;
}

function expiryDate(event: EventRow): string {
  return new Date(event.expires_at).toISOString().slice(0, 10);
}

export function expirySheet(event: EventRow, now = Date.now()): string {
  if (event.expires_at - now > EXPIRY_WARNING_DAYS * DAY_MS) return "";
  return `<dialog id="expiry-sheet" class="sheet" aria-labelledby="expiry-title">
<div class="sheet-header"><h2 id="expiry-title">Photos will be deleted</h2><button type="button" id="expiry-close" class="text">Close</button></div>
<p class="hint">These photos will be deleted on ${formatEventDate(expiryDate(event), now)}. Download them before then.</p>
<a id="expiry-download" class="button" href="/e/${event.share_token}/photos.zip" download>Download all</a>
</dialog>`;
}

export async function extendEvent(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const owned = await env.DB.prepare("SELECT extended FROM events WHERE id = ? AND host_email = ?")
    .bind(id, email)
    .first<{ extended: number }>();
  if (!owned) return notFound();
  if (owned.extended) return badRequest("This event has already been extended once.", 409);
  await env.DB.prepare(
    `UPDATE events SET expires_at = COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) + ${EVENT_LIFETIME_MS}, extended = 1 WHERE id = ? AND extended = 0`,
  )
    .bind(id)
    .run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

export async function downloadLink(env: Env, eventId: number): Promise<string> {
  const row = await env.DB.prepare("SELECT download_token FROM events WHERE id = ?").bind(eventId).first<{ download_token: string | null }>();
  const token = row?.download_token ?? newShareToken();
  if (!row?.download_token) await env.DB.prepare("UPDATE events SET download_token = ? WHERE id = ? AND download_token IS NULL").bind(token, eventId).run();
  return `${SHARE_ORIGIN}/download/${token}.zip`;
}

async function sendWarning(env: Env, event: EventRow, days: number): Promise<boolean> {
  const zip = await downloadLink(env, event.id);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: event.host_email,
      subject: `${event.name} will be deleted on ${expiryDate(event)}`,
      text: `Your event "${event.name}" is ${days} days old and expires on ${expiryDate(event)}. After that the event and all its photos are deleted for good.\n\nYou can extend it once by another 90 days here:\n\n${SHARE_ORIGIN}/host\n\nOr download every photo as a zip first:\n\n${zip}`,
      html: emailHtml({
        eventName: event.name,
        wrapper: event.wrapper,
        paragraphs: [`Your event "${event.name}" is ${days} days old and expires on ${expiryDate(event)}. After that the event and all its photos are deleted for good.`, "You can extend it once by another 90 days."],
        button: { label: "Extend the event", url: `${SHARE_ORIGIN}/host` },
        secondary: { intro: "Or download every photo first:", label: "Download a zip", url: zip },
      }),
    }),
  });
  return sent.ok;
}

// The event is null when the link is unknown or expired.
export async function subscribeDigest(request: Request, env: Env, event: EventRow | null, guestId: string | null): Promise<Response> {
  if (request.method !== "POST") return notFound();
  if (!event) return notFound();
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "email" in data ? data.email : null;
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return badRequest("Enter a valid email address.");
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM digest_subscribers WHERE event_id = ?").bind(event.id).first<{ n: number }>();
  if (count!.n >= DIGEST_MAX_SUBSCRIBERS) return badRequest("Too many subscribers for this event.", 429);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING",
  )
    .bind(event.id, email, guestId, randomToken().slice(0, 32), now, now)
    .run();
  return new Response(null, { status: 204 });
}

export async function unsubscribeDigest(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return notFound();
  await env.DB.prepare("DELETE FROM digest_subscribers WHERE token = ?").bind(token).run();
  return renderAuthPage("Unsubscribed", "You’re unsubscribed", "You won’t get any more photo emails for this event.", "");
}

type Subscriber = { wrapper: string; id: number; email: string; token: string; last_sent_at: number; event_id: number; name: string; share_token: string; protected: number };

export async function runDigests(env: Env, now = Date.now()): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT s.id, s.email, s.token, s.last_sent_at, s.event_id, e.name, e.wrapper, e.share_token, e.password_hash IS NOT NULL AS protected
    FROM digest_subscribers s JOIN events e ON e.id = s.event_id WHERE s.last_sent_at <= ? AND ${REVEALED_SQL}`,
  )
    .bind(now - DIGEST_MIN_GAP_MS, now)
    .all<Subscriber>();
  for (const sub of subs.results) {
    const fresh = await env.DB.prepare(
      `SELECT id FROM photos WHERE event_id = ?1 AND approved = 1 AND created_at > ?2
        AND (guest_id IS NULL OR guest_id IS NOT (SELECT guest_id FROM digest_subscribers WHERE id = ?3))
      ORDER BY created_at DESC, rowid DESC`,
    )
      .bind(sub.event_id, sub.last_sent_at, sub.id)
      .all<{ id: string }>();
    const n = fresh.results.length;
    if (n === 0) continue;
    const link = `${SHARE_ORIGIN}/e/${sub.share_token}`;
    const unsubscribe = `${SHARE_ORIGIN}/unsubscribe/${sub.token}`;
    const verb = n === 1 ? "was" : "were";
    const thumbUrls = sub.protected ? [] : fresh.results.slice(0, DIGEST_THUMBS).map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: sub.email,
        subject: `${photoCount(n)} added to ${sub.name}`,
        text: `${photoCount(n)} ${verb} added to "${sub.name}".\n\nSee them here:\n${link}\n\nUnsubscribe:\n${unsubscribe}`,
        html: emailHtml({
          eventName: sub.name,
          wrapper: sub.wrapper,
          paragraphs: [`${photoCount(n)} ${verb} added to "${sub.name}".`],
          thumbUrls,
          button: { label: "See them all", url: link },
          unsubscribeUrl: unsubscribe,
        }),
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!sent.ok) continue;
    await env.DB.prepare("UPDATE digest_subscribers SET last_sent_at = ? WHERE id = ?").bind(now, sub.id).run();
  }
}

type RecapSubscriber = { wrapper: string; id: number; email: string; token: string; event_id: number; name: string; share_token: string; protected: number };

export async function runRecaps(env: Env, now = Date.now()): Promise<void> {
  const subs = await env.DB.prepare(
    `SELECT s.id, s.email, s.token, s.event_id, e.name, e.wrapper, e.share_token, e.password_hash IS NOT NULL AS protected
    FROM digest_subscribers s JOIN events e ON e.id = s.event_id
    WHERE s.recap_sent_at IS NULL AND strftime('%s', e.event_date) * 1000 + ? <= ?
      AND COALESCE(e.expires_at, e.created_at + ${EVENT_LIFETIME_MS}) > ? AND ${REVEALED_SQL}`,
  )
    .bind(RECAP_DELAY_DAYS * DAY_MS, now, now, now)
    .all<RecapSubscriber>();
  for (const sub of subs.results) {
    const starred = await env.DB.prepare(
      "SELECT id FROM photos WHERE event_id = ? AND approved = 1 AND starred_at IS NOT NULL ORDER BY starred_at DESC, rowid DESC LIMIT ?",
    )
      .bind(sub.event_id, RECAP_THUMBS)
      .all<{ id: string }>();
    if (starred.results.length === 0) continue;
    const link = `${SHARE_ORIGIN}/e/${sub.share_token}`;
    const unsubscribe = `${SHARE_ORIGIN}/unsubscribe/${sub.token}`;
    const ownEvent = `${SHARE_ORIGIN}/login`;
    const thumbUrls = sub.protected ? [] : starred.results.map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: sub.email,
        subject: `Highlights from ${sub.name}`,
        text: `The host picked the highlights from "${sub.name}".\n\nSee them here:\n${link}\n\nWant photos from your own event? Make one here:\n${ownEvent}\n\nUnsubscribe:\n${unsubscribe}`,
        html: emailHtml({
          eventName: sub.name,
          wrapper: sub.wrapper,
          paragraphs: [`The host picked the highlights from "${sub.name}".`],
          thumbUrls,
          button: { label: "See the event", url: link },
          secondary: { intro: "Want photos from your own event?", label: "Make your own event", url: ownEvent },
          unsubscribeUrl: unsubscribe,
        }),
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!sent.ok) continue;
    await env.DB.prepare("UPDATE digest_subscribers SET recap_sent_at = ? WHERE id = ?").bind(now, sub.id).run();
  }
}

type SummaryEvent = EventRow & { photos: number; guests: number; waiting: number };

// Sent once, the morning after the event date, unless the event was created after that morning.
export async function runHostSummaries(env: Env, now = Date.now()): Promise<void> {
  const due = await env.DB.prepare(
    `SELECT e.id, e.host_email, e.name, e.wrapper, e.event_date, e.share_token, COALESCE(e.expires_at, e.created_at + ${EVENT_LIFETIME_MS}) AS expires_at,
      COUNT(p.id) AS photos, COUNT(DISTINCT COALESCE(p.guest_id, p.guest_name)) AS guests,
      COALESCE(SUM(p.approved = 0), 0) AS waiting
    FROM events e JOIN photos p ON p.event_id = e.id
    WHERE e.summary_sent_at IS NULL
      AND strftime('%s', e.event_date) * 1000 + ?1 <= ?2
      AND e.created_at < strftime('%s', e.event_date) * 1000 + ?1
      AND COALESCE(e.expires_at, e.created_at + ${EVENT_LIFETIME_MS}) > ?2
    GROUP BY e.id`,
  )
    .bind(DAY_MS, now)
    .all<SummaryEvent>();
  for (const event of due.results) {
    const zip = await downloadLink(env, event.id);
    const guests = `${formatCount(event.guests)} ${event.guests === 1 ? "guest" : "guests"}`;
    const waiting = event.waiting > 0 ? `\n\n${photoCount(event.waiting)} ${event.waiting === 1 ? "is" : "are"} waiting for your approval.` : "";
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: event.host_email,
        subject: `${photoCount(event.photos)} from ${guests} at ${event.name}`,
        text: `${photoCount(event.photos)} came in from ${guests} at "${event.name}".${waiting}\n\nSee the event:\n${SHARE_ORIGIN}/host/events/${event.id}\n\nDownload every photo as a zip:\n${zip}`,
        html: emailHtml({
          eventName: event.name,
          wrapper: event.wrapper,
          paragraphs: [`${photoCount(event.photos)} came in from ${guests} at "${event.name}".`, ...(event.waiting > 0 ? [waiting.trim()] : [])],
          button: { label: "See the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
          secondary: { intro: "Or download every photo:", label: "Download a zip", url: zip },
        }),
      }),
    });
    if (!sent.ok) continue;
    await env.DB.prepare("UPDATE events SET summary_sent_at = ? WHERE id = ? AND summary_sent_at IS NULL").bind(now, event.id).run();
  }
}

async function deleteEvent(env: Env, id: number): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.PHOTOS.list({ prefix: `events/${id}/`, cursor });
    if (page.objects.length > 0) await env.PHOTOS.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM photo_reports WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM photos WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM albums WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM face_optins WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM upload_failures WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM invites WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM guest_opens WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM guestbook WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM password_attempts WHERE event_id = ?").bind(id),
    env.DB.prepare("DELETE FROM events WHERE id = ?").bind(id),
  ]);
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  const expired = await env.DB.prepare(`SELECT id FROM events WHERE COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) <= ?`)
    .bind(now)
    .all<{ id: number }>();
  for (const { id } of expired.results) await deleteEvent(env, id);
  await env.DB.prepare("DELETE FROM password_attempts WHERE attempted_at <= ?").bind(now - ATTEMPT_WINDOW_MS).run();
  await env.DB.prepare("DELETE FROM login_attempts WHERE attempted_at <= ?").bind(now - 60 * 60 * 1000).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare("DELETE FROM login_tokens WHERE expires_at <= ?").bind(now - DAY_MS).run();

  for (const { days, column } of WARNINGS) {
    const due = await env.DB.prepare(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE ${column} IS NULL AND created_at + ? <= ? AND COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}) > ?`,
    )
      .bind(days * DAY_MS, now, now)
      .all<EventRow>();
    for (const event of due.results) {
      if (!(await sendWarning(env, event, days))) continue;
      await env.DB.prepare(`UPDATE events SET ${column} = ? WHERE id = ?`).bind(now, event.id).run();
    }
  }
}
