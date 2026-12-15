import type { OwnedEvent } from "./core/host-session";
import { newShareToken, EVENT_LIVE } from "./core/event";
import { INVITE_COOKIE } from "./core/access";
import { EMAIL_PATTERN, FROM_ADDRESS } from "./auth";
import type { EventsRow, InvitesRow } from "./core/db-rows.generated";
import { emailBody } from "./core/email";
import { hasPaidFeatures, paidPlanOnly } from "./plans";
import { SHARE_ORIGIN, badRequest, escapeHtml, html, notFound } from "./core/html";
import { STYLES } from "./pages/styles";

export const INVITE_ONLY_PATH_PATTERN = /^\/host\/events\/(\d+)\/invite-only$/;
export const INVITES_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites$/;
export const INVITE_REMOVE_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites\/remove$/;
export const INVITE_LINK_PATH_PATTERN = /^\/e\/([0-9a-f]{32})\/invite-link$/;
export const INVITE_OPEN_PATH_PATTERN = /^\/i\/([0-9a-f]{32})$/;
const INVITE_COOKIE_TTL_S = 90 * 24 * 60 * 60;
const INVITE_EMAIL_MAX = 254;

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { location, ...headers } });
}

export async function setInviteOnly(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const inviteOnly = form.get("invite_only") === "1" ? 1 : 0;
  if (inviteOnly === 1 && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await env.DB.prepare("UPDATE events SET invite_only = ? WHERE id = ?").bind(inviteOnly, event.id).run();
  return redirect(`/host/events/${event.id}`);
}

function sendInviteEmail(env: Env, event: { name: string; wrapper: string }, guestEmail: string, inviteToken: string): Promise<Response> {
  const eventName = event.name;
  const link = `${SHARE_ORIGIN}/i/${inviteToken}`;
  const intro = `You’re invited to the photo event "${eventName}". Open your personal link to view and add photos.`;
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: guestEmail,
      subject: `You’re invited to ${eventName}`,
      ...emailBody({
        preheader: `Open the link to add your photos to ${eventName}`,
        eventName,
        wrapper: event.wrapper,
        paragraphs: [intro, "This link is only for you. Please don’t share it."],
        button: { label: "Open the event", url: link },
      }),
    }),
  });
}

export async function addInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  if (guestEmail.length > INVITE_EMAIL_MAX || !EMAIL_PATTERN.test(guestEmail)) return badRequest("Enter a valid email address.");

  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING")
    .bind(event.id, guestEmail, newShareToken(), Date.now())
    .run();
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(event.id, guestEmail).first<Pick<InvitesRow, "token">>();
  const sent = await sendInviteEmail(env, event, guestEmail, invite!.token);
  if (!sent.ok) return badRequest("We couldn’t send the invitation. Please try again.", 502);
  return redirect(`/host/events/${event.id}`);
}

export async function removeInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const removed = await env.DB.prepare("DELETE FROM invites WHERE email = ? AND event_id = ?").bind(guestEmail, event.id).run();
  return removed.meta.changes === 0 ? notFound() : redirect(`/host/events/${event.id}`);
}

// Opening a personal link is the only sign-in on an invite-only event.
export async function openInvite(env: Env, inviteToken: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT share_token FROM events WHERE id = (SELECT event_id FROM invites WHERE token = ?) AND ${EVENT_LIVE}`,
  )
    .bind(inviteToken, Date.now())
    .first<Pick<EventsRow, "share_token">>();
  if (!row) return notFound();
  const cookie = `${INVITE_COOKIE}=${inviteToken}; Path=/e/${row.share_token}; Max-Age=${INVITE_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
  return redirect(`/e/${row.share_token}`, { "set-cookie": cookie });
}

function emailPage(title: string, lead: string): Response {
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>${STYLES}</head>
<body class="host auth">
<header class="appbar"><h1>${escapeHtml(title)}</h1></header>
<main>
<p>${escapeHtml(lead)}</p>
</main>
</body>
</html>`);
}

// Answers the same for every address, so the page never reveals who is invited.
export async function requestInviteLink(request: Request, env: Env, shareToken: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT id, name, wrapper FROM events WHERE share_token = ? AND invite_only = 1 AND ${EVENT_LIVE}`)
    .bind(shareToken, Date.now())
    .first<Pick<EventsRow, "id" | "name" | "wrapper">>();
  if (!event) return notFound();
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(event.id, guestEmail).first<Pick<InvitesRow, "token">>();
  if (invite) await sendInviteEmail(env, event, guestEmail, invite.token).catch(() => null);
  return emailPage("Check your email", "If that address is invited, we’ve sent it a personal link.");
}
