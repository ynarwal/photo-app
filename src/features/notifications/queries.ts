import { FALLBACK_LIFETIME_MS } from "../../core/event";
import { SHARED_SQL } from "../../core/reveal";
import type { Endpoint, NewSubscription, Subscription } from "./subscription";

export type DueNotification = Subscription & { id: number; hasFailed: boolean; eventId: number; eventName: string; photos: number; clips: number; waiting: number };
export type DueGuestNotification = Subscription & { id: number; hasFailed: boolean; eventName: string; shareToken: string; icon: string | null; photos: number; clips: number };
// How a guest reached the event. The invite cookie is null, or a token that may not be real.
export type GuestAccess = { guestId: string; inviteCookie: string | null };

export async function saveSubscription(env: Env, eventId: number, email: string, { endpoint, p256dh, auth }: NewSubscription, now: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
      ON CONFLICT (event_id, endpoint) DO UPDATE SET email = ?2, p256dh = ?4, auth = ?5, notified_at = ?6, failed_at = NULL`,
  )
    .bind(eventId, email, endpoint, p256dh, auth, now)
    .run();
}

export async function removeSubscription(env: Env, eventId: number, endpoint: Endpoint): Promise<void> {
  await env.DB.prepare("DELETE FROM push_subscriptions WHERE event_id = ? AND endpoint = ?").bind(eventId, endpoint).run();
}

export async function hasSubscription(env: Env, eventId: number, email: string, endpoint: Endpoint): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS ok FROM push_subscriptions WHERE event_id = ? AND email = ? AND endpoint = ?").bind(eventId, email, endpoint).first();
  return row !== null;
}

function parseDue(row: Record<string, unknown>): DueNotification {
  const { id, endpoint, p256dh, auth, event_id: eventId, name: eventName, photos, clips, waiting, failed_at } = row;
  const hasDevice = typeof id === "number" && typeof endpoint === "string" && typeof p256dh === "string" && typeof auth === "string";
  const hasEvent = typeof eventId === "number" && typeof eventName === "string" && typeof photos === "number" && typeof clips === "number" && typeof waiting === "number";
  if (!hasDevice || !hasEvent) throw new Error("A device due a notification has a column of the wrong type");
  return { id, hasFailed: failed_at !== null, endpoint, p256dh, auth, eventId, eventName, photos, clips, waiting };
}

// Devices whose host still manages a live event with guest photos since the last notification. Longest waiting first, after which come the ones that failed last time, longest since a try first.
// Every guest is counted in event_guests as they add a photo, and the host never is.
export async function dueNotifications(env: Env, until: number, now: number, limit: number): Promise<DueNotification[]> {
  const due = await env.DB.prepare(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, s.failed_at, s.event_id, e.name, COUNT(*) AS photos, SUM(p.duration_ms IS NOT NULL) AS clips, SUM(p.approved = 0) AS waiting
    FROM push_subscriptions s
      JOIN events e ON e.id = s.event_id
      JOIN photos p ON p.event_id = e.id AND p.created_at > s.notified_at AND p.created_at <= ?1
    WHERE COALESCE(e.expires_at, e.created_at + ?4) > ?2
      AND (e.site_id IS NULL AND e.host_email = s.email OR e.site_id IN (SELECT site_id FROM site_members WHERE email = s.email))
      AND EXISTS (SELECT 1 FROM event_guests g WHERE g.event_id = e.id AND g.guest_id = p.guest_id)
    GROUP BY s.id ORDER BY s.failed_at IS NOT NULL, COALESCE(s.failed_at, s.notified_at), s.id LIMIT ?3`,
  )
    .bind(until, now, limit, FALLBACK_LIFETIME_MS)
    .all();
  return due.results.map(parseDue);
}

export async function markNotified(env: Env, id: number, until: number): Promise<void> {
  await env.DB.prepare("UPDATE push_subscriptions SET notified_at = ?, failed_at = NULL WHERE id = ?").bind(until, id).run();
}

export async function markFailed(env: Env, id: number, now: number): Promise<void> {
  await env.DB.prepare("UPDATE push_subscriptions SET failed_at = ? WHERE id = ?").bind(now, id).run();
}

export async function dropSubscription(env: Env, id: number): Promise<void> {
  await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(id).run();
}

// Records how the guest got in, so losing that access also stops their notifications.
export async function saveGuestSubscription(env: Env, eventId: number, { guestId, inviteCookie }: GuestAccess, icon: string | null, { endpoint, p256dh, auth }: NewSubscription, now: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO guest_push_subscriptions (event_id, guest_id, share_token, password_version, invite_token, icon, endpoint, p256dh, auth, created_at, notified_at)
      SELECT id, ?2, share_token, password_version, (SELECT token FROM invites WHERE event_id = ?1 AND token = ?3), ?4, ?5, ?6, ?7, ?8, ?8 FROM events WHERE id = ?1
      ON CONFLICT (event_id, endpoint) DO UPDATE SET guest_id = excluded.guest_id, share_token = excluded.share_token, password_version = excluded.password_version,
        invite_token = excluded.invite_token, icon = excluded.icon, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at, notified_at = excluded.notified_at, failed_at = NULL`,
  )
    .bind(eventId, guestId, inviteCookie, icon, endpoint, p256dh, auth, now)
    .run();
}

// Whether this device is on. The guest is inside the event now, so a device from before a new link or password carries on.
export async function renewGuestSubscription(env: Env, eventId: number, { guestId, inviteCookie }: GuestAccess, endpoint: Endpoint): Promise<boolean> {
  const renewed = await env.DB.prepare(
    `UPDATE guest_push_subscriptions SET guest_id = ?2, share_token = e.share_token, password_version = e.password_version,
        invite_token = (SELECT token FROM invites WHERE event_id = ?1 AND token = ?3)
      FROM events e WHERE e.id = ?1 AND event_id = ?1 AND endpoint = ?4`,
  )
    .bind(eventId, guestId, inviteCookie, endpoint)
    .run();
  return renewed.meta.changes > 0;
}

export async function removeGuestSubscription(env: Env, eventId: number, endpoint: Endpoint): Promise<void> {
  await env.DB.prepare("DELETE FROM guest_push_subscriptions WHERE event_id = ? AND endpoint = ?").bind(eventId, endpoint).run();
}

function parseDueGuest(row: Record<string, unknown>): DueGuestNotification {
  const { id, endpoint, p256dh, auth, name: eventName, share_token: shareToken, icon, photos, clips, failed_at } = row;
  const hasDevice = typeof id === "number" && typeof endpoint === "string" && typeof p256dh === "string" && typeof auth === "string";
  const hasEvent = typeof eventName === "string" && typeof shareToken === "string" && typeof photos === "number" && typeof clips === "number";
  const hasIcon = icon === null || typeof icon === "string";
  if (!hasDevice || !hasEvent || !hasIcon) throw new Error("A guest's device due a notification has a column of the wrong type");
  return { id, hasFailed: failed_at !== null, endpoint, p256dh, auth, eventName, shareToken, icon, photos, clips };
}

// Devices whose guest can still open the event and may now see photos others added since the last notification.
// The first notification doesn't wait; after that a device waits until `quietSince`.
export async function dueGuestNotifications(env: Env, until: number, now: number, quietSince: number, limit: number): Promise<DueGuestNotification[]> {
  const due = await env.DB.prepare(
    `WITH ready AS (
      SELECT s.id, s.endpoint, s.p256dh, s.auth, s.icon, s.notified_at, s.failed_at, e.name, e.share_token,
        (SELECT json_array(COUNT(*), COALESCE(SUM(p.duration_ms IS NOT NULL), 0)) FROM photos p WHERE p.event_id = s.event_id AND ${SHARED_SQL}
          AND (p.shared_at IS NULL AND p.created_at > s.notified_at AND p.created_at <= ?1 OR p.shared_at > s.notified_at AND p.shared_at <= ?1)
          AND p.guest_id IS NOT s.guest_id
          AND NOT EXISTS (SELECT 1 FROM photo_uploaders u WHERE u.photo_id = p.id AND u.guest_id = s.guest_id)) AS counts
      FROM guest_push_subscriptions s JOIN events e ON e.id = s.event_id
      WHERE (s.notified_at = s.created_at OR s.notified_at <= ?3)
        AND COALESCE(e.expires_at, e.created_at + ?5) > ?2
        AND (e.reveal_mode = 'now' OR e.reveal_mode = 'at' AND e.reveal_at <= ?2)
        AND s.share_token = e.share_token
        AND (e.password_hash IS NULL OR s.password_version = e.password_version)
        AND (e.invite_only = 0 OR EXISTS (SELECT 1 FROM invites i WHERE i.event_id = e.id AND i.token = s.invite_token))
    )
    SELECT *, counts ->> 0 AS photos, counts ->> 1 AS clips FROM ready WHERE counts ->> 0 > 0 ORDER BY failed_at IS NOT NULL, COALESCE(failed_at, notified_at), id LIMIT ?4`,
  )
    .bind(until, now, quietSince, limit, FALLBACK_LIFETIME_MS)
    .all();
  return due.results.map(parseDueGuest);
}

export async function markGuestNotified(env: Env, id: number, until: number): Promise<void> {
  await env.DB.prepare("UPDATE guest_push_subscriptions SET notified_at = ?, failed_at = NULL WHERE id = ?").bind(until, id).run();
}

export async function markGuestFailed(env: Env, id: number, now: number): Promise<void> {
  await env.DB.prepare("UPDATE guest_push_subscriptions SET failed_at = ? WHERE id = ?").bind(now, id).run();
}

export async function dropGuestSubscription(env: Env, id: number): Promise<void> {
  await env.DB.prepare("DELETE FROM guest_push_subscriptions WHERE id = ?").bind(id).run();
}
