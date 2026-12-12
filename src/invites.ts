import { newShareToken } from "./access";
import { EMAIL_PATTERN, FROM_ADDRESS, getCookie, sessionEmail } from "./auth";
import { emailHtml } from "./email";
import { EVENT_LIVE } from "./expiry";
import { joinScreen } from "./join";
import { APP_NAME, SHARE_ORIGIN, badRequest, escapeHtml, html, notFound, previewTags } from "./html";
import { STYLES } from "./pages/styles";

export const INVITE_ONLY_PATH_PATTERN = /^\/host\/events\/(\d+)\/invite-only$/;
export const INVITES_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites$/;
export const INVITE_REMOVE_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites\/remove$/;
export const INVITE_LINK_PATH_PATTERN = /^\/e\/([0-9a-f]{32})\/invite-link$/;
export const INVITE_OPEN_PATH_PATTERN = /^\/i\/([0-9a-f]{32})$/;
const EVENT_ROUTE_PATTERN = /^\/e\/([0-9a-f]{32})(\/.*)?$/;
const INVITE_COOKIE = "invite";
const INVITE_COOKIE_TTL_S = 90 * 24 * 60 * 60;
const INVITE_EMAIL_MAX = 254;

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { location, ...headers } });
}

export async function setInviteOnly(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const inviteOnly = form.get("invite_only") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET invite_only = ? WHERE id = ? AND host_email = ?").bind(inviteOnly, id, email).run();
  return updated.meta.changes === 0 ? notFound() : redirect(`/host/events/${id}`);
}

function sendInviteEmail(env: Env, event: { name: string; wrapper: string }, guestEmail: string, inviteToken: string): Promise<Response> {
  const eventName = event.name;
  const link = `${SHARE_ORIGIN}/i/${inviteToken}`;
  const intro = `You're invited to the photo event "${eventName}". Open your personal link to view and add photos.`;
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: guestEmail,
      subject: `You're invited to ${eventName}`,
      text: `You're invited to the photo event "${eventName}". Open your personal link to view and add photos:\n\n${link}\n\nThis link is only for you. Please don't share it.`,
      html: emailHtml({
        eventName,
        wrapper: event.wrapper,
        paragraphs: [intro, "This link is only for you. Please don't share it."],
        button: { label: "Open the event", url: link },
      }),
    }),
  });
}

export async function addInvite(request: Request, env: Env, id: string): Promise<Response> {
  const hostEmail = await sessionEmail(request, env);
  if (!hostEmail) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare("SELECT id, name, wrapper FROM events WHERE id = ? AND host_email = ?").bind(id, hostEmail).first<{ id: number; name: string; wrapper: string }>();
  if (!event) return notFound();
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  if (guestEmail.length > INVITE_EMAIL_MAX || !EMAIL_PATTERN.test(guestEmail)) return badRequest("Enter a valid email address.");

  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING")
    .bind(event.id, guestEmail, newShareToken(), Date.now())
    .run();
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(event.id, guestEmail).first<{ token: string }>();
  const sent = await sendInviteEmail(env, event, guestEmail, invite!.token);
  if (!sent.ok) return badRequest("We couldn't send the invitation. Please try again.", 502);
  return redirect(`/host/events/${id}`);
}

export async function removeInvite(request: Request, env: Env, id: string): Promise<Response> {
  const hostEmail = await sessionEmail(request, env);
  if (!hostEmail) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const removed = await env.DB.prepare("DELETE FROM invites WHERE email = ? AND event_id = (SELECT id FROM events WHERE id = ? AND host_email = ?)")
    .bind(guestEmail, id, hostEmail)
    .run();
  return removed.meta.changes === 0 ? notFound() : redirect(`/host/events/${id}`);
}

// Opening a personal link is the only sign-in on an invite-only event.
export async function openInvite(env: Env, inviteToken: string): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT share_token FROM events WHERE id = (SELECT event_id FROM invites WHERE token = ?) AND ${EVENT_LIVE}`,
  )
    .bind(inviteToken, Date.now())
    .first<{ share_token: string }>();
  if (!row) return notFound();
  const cookie = `${INVITE_COOKIE}=${inviteToken}; Path=/e/${row.share_token}; Max-Age=${INVITE_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
  return redirect(`/e/${row.share_token}`, { "set-cookie": cookie });
}

// Blocks every /e/ route of an invite-only event unless the visitor holds an invite or is the host.
export async function inviteGate(request: Request, env: Env, pathname: string): Promise<Response | null> {
  const linkMatch = INVITE_LINK_PATH_PATTERN.exec(pathname);
  if (linkMatch && request.method === "POST") return requestInviteLink(request, env, linkMatch[1]!);

  const match = EVENT_ROUTE_PATTERN.exec(pathname);
  if (!match) return null;
  const event = await env.DB.prepare("SELECT id, host_email FROM events WHERE share_token = ? AND invite_only = 1")
    .bind(match[1]!)
    .first<{ id: number; host_email: string }>();
  if (!event) return null;
  const inviteToken = getCookie(request, INVITE_COOKIE) ?? "";
  const invited = await env.DB.prepare("SELECT 1 AS ok FROM invites WHERE event_id = ? AND token = ?").bind(event.id, inviteToken).first();
  if (invited) return null;
  if ((await sessionEmail(request, env)) === event.host_email) return null;
  const isEventPage = pathname === `/e/${match[1]}` && request.method === "GET";
  if (!isEventPage) return notFound();
  const form = `<form method="post" action="/e/${match[1]}/invite-link">
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="email" autofocus></label>
<button type="submit">Email me my link</button>
</form>`;
  return joinScreen({ title: APP_NAME, head: `<meta name="robots" content="noindex">${previewTags(APP_NAME, "Add your photos to an event")}` }, "This event is invite-only. Enter your email and we'll send your personal link if you're invited.", form, null);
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
async function requestInviteLink(request: Request, env: Env, shareToken: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT id, name, wrapper FROM events WHERE share_token = ? AND invite_only = 1 AND ${EVENT_LIVE}`)
    .bind(shareToken, Date.now())
    .first<{ id: number; name: string; wrapper: string }>();
  if (!event) return notFound();
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(event.id, guestEmail).first<{ token: string }>();
  if (invite) await sendInviteEmail(env, event, guestEmail, invite.token).catch(() => null);
  return emailPage("Check your email", "If that address is invited, we've sent it a personal link.");
}
