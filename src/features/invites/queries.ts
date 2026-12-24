import { newShareToken, EVENT_LIVE, EVENT_SITE_ORIGIN, type EventRow } from "../../core/event";
import type { EventsRow, InvitesRow } from "../../core/db-rows.generated";

export type InviteOnlyEvent = Pick<EventRow, "id" | "name" | "site_origin">;

export async function saveInviteOnly(env: Env, eventId: number, inviteOnly: 0 | 1): Promise<void> {
  await env.DB.prepare("UPDATE events SET invite_only = ? WHERE id = ?").bind(inviteOnly, eventId).run();
}

function inviteStatement(env: Env, eventId: number, guestEmail: string): D1PreparedStatement {
  return env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(eventId, guestEmail);
}

export async function findInviteToken(env: Env, eventId: number, guestEmail: string): Promise<string | null> {
  const invite = await inviteStatement(env, eventId, guestEmail).first<Pick<InvitesRow, "token">>();
  return invite?.token ?? null;
}

export async function inviteGuest(env: Env, eventId: number, guestEmail: string): Promise<string> {
  const [, invites] = await env.DB.batch<Pick<InvitesRow, "token">>([
    env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING").bind(eventId, guestEmail, newShareToken(), Date.now()),
    inviteStatement(env, eventId, guestEmail),
  ]);
  const invite = invites?.results[0];
  if (!invite) throw new Error("the invite wasn't saved");
  return invite.token;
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
  return env.DB.prepare(`SELECT id, name, ${EVENT_SITE_ORIGIN} FROM events WHERE share_token = ? AND invite_only = 1 AND ${EVENT_LIVE}`)
    .bind(shareToken, Date.now())
    .first<InviteOnlyEvent>();
}

export function invitedStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT email FROM invites WHERE event_id = ? ORDER BY created_at, email").bind(eventId);
}

function toEmail(row: unknown): string {
  const email = typeof row === "object" && row !== null && "email" in row ? row.email : null;
  if (typeof email !== "string") throw new Error("An invite row has no email");
  return email;
}

export function invitedEmails(result: D1Result): string[] {
  return result.results.map(toEmail);
}
