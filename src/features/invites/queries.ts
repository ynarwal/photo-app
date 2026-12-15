import { newShareToken, EVENT_LIVE } from "../../core/event";
import type { EventsRow, InvitesRow } from "../../core/db-rows.generated";

export type InviteOnlyEvent = Pick<EventsRow, "id" | "name" | "wrapper">;

export async function saveInviteOnly(env: Env, eventId: number, inviteOnly: 0 | 1): Promise<void> {
  await env.DB.prepare("UPDATE events SET invite_only = ? WHERE id = ?").bind(inviteOnly, eventId).run();
}

export async function findInviteToken(env: Env, eventId: number, guestEmail: string): Promise<string | null> {
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(eventId, guestEmail).first<Pick<InvitesRow, "token">>();
  return invite?.token ?? null;
}

export async function inviteGuest(env: Env, eventId: number, guestEmail: string): Promise<string> {
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING")
    .bind(eventId, guestEmail, newShareToken(), Date.now())
    .run();
  return (await findInviteToken(env, eventId, guestEmail))!;
}

export async function removeGuest(env: Env, eventId: number, guestEmail: string): Promise<boolean> {
  const removed = await env.DB.prepare("DELETE FROM invites WHERE email = ? AND event_id = ?").bind(guestEmail, eventId).run();
  return removed.meta.changes > 0;
}

export async function findInvitedEventToken(env: Env, inviteToken: string): Promise<string | null> {
  const row = await env.DB.prepare(
    `SELECT share_token FROM events WHERE id = (SELECT event_id FROM invites WHERE token = ?) AND ${EVENT_LIVE}`,
  )
    .bind(inviteToken, Date.now())
    .first<Pick<EventsRow, "share_token">>();
  return row?.share_token ?? null;
}

export async function findLiveInviteOnlyEvent(env: Env, shareToken: string): Promise<InviteOnlyEvent | null> {
  return env.DB.prepare(`SELECT id, name, wrapper FROM events WHERE share_token = ? AND invite_only = 1 AND ${EVENT_LIVE}`)
    .bind(shareToken, Date.now())
    .first<InviteOnlyEvent>();
}
