import { DAY_MS, newShareToken, EVENT_LIVE, EVENT_SITE_ORIGIN, type EventRow } from "../../core/event";
import type { EventsRow, InvitesRow } from "../../core/db-rows.generated";
import { endDownloadLinks } from "../../core/queries";

const HOUR_MS = 60 * 60 * 1000;
export const HOST_EMAILS_PER_HOUR = 100;
export const ADDRESS_EMAILS_PER_DAY = 5;
export const LINK_REQUESTS_PER_HOUR = 10;

export type InviteOnlyEvent = Pick<EventRow, "id" | "name" | "site_origin">;

export async function saveInviteOnly(env: Env, eventId: number, inviteOnly: 0 | 1): Promise<void> {
  const save = env.DB.prepare("UPDATE events SET invite_only = ? WHERE id = ?").bind(inviteOnly, eventId);
  await env.DB.batch(inviteOnly === 1 ? [save, ...endDownloadLinks(env, eventId)] : [save]);
}

function inviteStatement(env: Env, eventId: number, guestEmail: string): D1PreparedStatement {
  return env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(eventId, guestEmail);
}

export async function findInviteToken(env: Env, eventId: number, guestEmail: string): Promise<string | null> {
  const invite = await inviteStatement(env, eventId, guestEmail).first<Pick<InvitesRow, "token">>();
  return invite?.token ?? null;
}

export type SavedInvite = { token: string; isNew: boolean; mayEmail: boolean };

// Counts an invitation email in the statement that checks the limits, so emails sent together can't pass them.
// The sender is null when a guest asked for their own link again. With a new invite's token, it counts only if that invite was saved.
function claimEmailStatement(env: Env, sender: string | null, guestEmail: string, now: number, newInviteToken: string | null = null): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO invite_sends (sender, email, sent_at) SELECT ?1, ?2, ?3
      WHERE (?1 IS NULL OR (SELECT COUNT(*) FROM invite_sends WHERE sender = ?1 AND sent_at > ?4) < ?5)
      AND (SELECT COUNT(*) FROM invite_sends WHERE email = ?2 AND sent_at > ?6) < ?7
      AND (?8 IS NULL OR EXISTS (SELECT 1 FROM invites WHERE token = ?8)) RETURNING sent_at`,
  ).bind(sender, guestEmail, now, now - HOUR_MS, HOST_EMAILS_PER_HOUR, now - DAY_MS, ADDRESS_EMAILS_PER_DAY, newInviteToken);
}

function oldSendsStatement(env: Env, now: number): D1PreparedStatement {
  return env.DB.prepare("DELETE FROM invite_sends WHERE sent_at <= ?").bind(now - DAY_MS);
}

// Null when the guest list is full. An address already on it keeps its invite and is not emailed again.
export async function inviteGuest(env: Env, eventId: number, guestEmail: string, sender: string, cap: number): Promise<SavedInvite | null> {
  const now = Date.now();
  const token = newShareToken();
  const [before, , after, , claimed] = await env.DB.batch<Pick<InvitesRow, "token">>([
    inviteStatement(env, eventId, guestEmail),
    env.DB.prepare(
      "INSERT INTO invites (event_id, email, token, created_at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM invites WHERE event_id = ?1) < ?5 ON CONFLICT (event_id, email) DO NOTHING",
    ).bind(eventId, guestEmail, token, now, cap),
    inviteStatement(env, eventId, guestEmail),
    oldSendsStatement(env, now),
    claimEmailStatement(env, sender, guestEmail, now, token),
  ]);
  const existing = before?.results[0];
  if (existing) return { token: existing.token, isNew: false, mayEmail: false };
  if (!after?.results[0]) return null;
  return { token, isNew: true, mayEmail: (claimed?.results.length ?? 0) > 0 };
}

export async function claimInviteEmail(env: Env, sender: string | null, guestEmail: string, now: number): Promise<boolean> {
  const [, claimed] = await env.DB.batch([oldSendsStatement(env, now), claimEmailStatement(env, sender, guestEmail, now)]);
  return (claimed?.results.length ?? 0) > 0;
}

export async function claimLinkRequest(env: Env, ip: string, now: number): Promise<boolean> {
  const claimed = await env.DB.prepare(
    "INSERT INTO invite_sends (ip, sent_at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM invite_sends WHERE ip = ?1 AND sent_at > ?3) < ?4 RETURNING sent_at",
  )
    .bind(ip, now, now - HOUR_MS, LINK_REQUESTS_PER_HOUR)
    .first();
  return claimed !== null;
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
