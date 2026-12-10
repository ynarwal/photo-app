import { newShareToken } from "./access";
import { EMAIL_PATTERN, FROM_ADDRESS, getCookie, sessionEmail } from "./auth";
import { EVENT_LIVE } from "./expiry";
import { SHARE_ORIGIN, badRequest, notFound } from "./html";

export const INVITE_ONLY_PATH_PATTERN = /^\/host\/events\/(\d+)\/invite-only$/;
export const INVITES_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites$/;
export const INVITE_REMOVE_PATH_PATTERN = /^\/host\/events\/(\d+)\/invites\/remove$/;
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

export async function addInvite(request: Request, env: Env, id: string): Promise<Response> {
  const hostEmail = await sessionEmail(request, env);
  if (!hostEmail) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare("SELECT id, name FROM events WHERE id = ? AND host_email = ?").bind(id, hostEmail).first<{ id: number; name: string }>();
  if (!event) return notFound();
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  if (guestEmail.length > INVITE_EMAIL_MAX || !EMAIL_PATTERN.test(guestEmail)) return badRequest("Enter a valid email address.");

  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (event_id, email) DO NOTHING")
    .bind(event.id, guestEmail, newShareToken(), Date.now())
    .run();
  const invite = await env.DB.prepare("SELECT token FROM invites WHERE event_id = ? AND email = ?").bind(event.id, guestEmail).first<{ token: string }>();
  const link = `${SHARE_ORIGIN}/i/${invite!.token}`;
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: guestEmail,
      subject: `You're invited to ${event.name}`,
      text: `You're invited to the photo event "${event.name}". Open your personal link to view and add photos:\n\n${link}\n\nThis link is only for you. Please don't share it.`,
    }),
  });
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
  return notFound();
}
