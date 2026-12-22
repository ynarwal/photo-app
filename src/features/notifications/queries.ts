import { EVENT_LIFETIME_MS } from "../../core/event";
import type { Endpoint, NewSubscription, Subscription } from "./subscription";

export type DueNotification = Subscription & { id: number; eventId: number; eventName: string; photos: number; waiting: number };

export async function saveSubscription(env: Env, eventId: number, email: string, { endpoint, p256dh, auth }: NewSubscription, now: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
      ON CONFLICT (event_id, endpoint) DO UPDATE SET email = ?2, p256dh = ?4, auth = ?5, notified_at = ?6`,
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
  const { id, endpoint, p256dh, auth, event_id: eventId, name: eventName, photos, waiting } = row;
  const hasDevice = typeof id === "number" && typeof endpoint === "string" && typeof p256dh === "string" && typeof auth === "string";
  const hasEvent = typeof eventId === "number" && typeof eventName === "string" && typeof photos === "number" && typeof waiting === "number";
  if (!hasDevice || !hasEvent) throw new Error("A device due a notification has a column of the wrong type");
  return { id, endpoint, p256dh, auth, eventId, eventName, photos, waiting };
}

// Devices whose host still manages a live event with guest photos since the last notification, longest waiting first.
// Every guest is counted in event_guests as they add a photo, and the host never is.
export async function dueNotifications(env: Env, until: number, now: number, limit: number): Promise<DueNotification[]> {
  const due = await env.DB.prepare(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, s.event_id, e.name, COUNT(*) AS photos, SUM(p.approved = 0) AS waiting
    FROM push_subscriptions s
      JOIN events e ON e.id = s.event_id
      JOIN photos p ON p.event_id = e.id AND p.created_at > s.notified_at AND p.created_at <= ?1
    WHERE COALESCE(e.expires_at, e.created_at + ?4) > ?2
      AND (e.site_id IS NULL AND e.host_email = s.email OR e.site_id IN (SELECT site_id FROM site_members WHERE email = s.email))
      AND EXISTS (SELECT 1 FROM event_guests g WHERE g.event_id = e.id AND g.guest_id = p.guest_id)
    GROUP BY s.id ORDER BY s.notified_at, s.id LIMIT ?3`,
  )
    .bind(until, now, limit, EVENT_LIFETIME_MS)
    .all();
  return due.results.map(parseDue);
}

export async function markNotified(env: Env, id: number, until: number): Promise<void> {
  await env.DB.prepare("UPDATE push_subscriptions SET notified_at = ? WHERE id = ?").bind(until, id).run();
}

export async function dropSubscription(env: Env, id: number): Promise<void> {
  await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(id).run();
}
