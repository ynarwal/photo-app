import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { inviteLinkGate } from "../../core/access";
import { EMAIL_PATTERN, emailBody, emailCompany, sendEmail } from "../../core/email";
import type { SiteTheme } from "../../core/theme";
import { badRequest, notFound } from "../../core/html";
import { originFor } from "../../core/site";
import { findInviteOnlyEvent } from "../../core/queries";
import { INVITE_COOKIE, hasPaidFeatures, paidPlanOnly } from "../../core/event";
import { claimInviteEmail, claimLinkRequest, findInviteToken, findInvitedEventToken, findLiveInviteOnlyEvent, inviteGuest, removeGuest, saveInviteOnly } from "./queries";
import { GUEST_LIMITS } from "../plans";
import { emailPage } from "./views";
import { backToHostPage } from "../../core/host-pages";

const INVITE_COOKIE_TTL_S = 90 * 24 * 60 * 60;
const INVITE_EMAIL_MAX = 254;
// For events made before pricing, which have no guest limit.
const INVITES_MAX = 500;

export const routes = new Hono<AppEnv>();

routes.get("/i/:token{[0-9a-f]{32}}", (c) => {
  // Hono also routes HEAD and percent-decoded paths here; they have always got 404.
  const isHead = c.req.method === "HEAD";
  const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
  if (isHead || wasEncoded) return notFound();
  return openInvite(c.env, c.req.param("token"));
});
routes.post(`${EVENT_BASE_PATH}/invite-link`, inviteLinkGate(), (c) => requestInviteLink(c.req.raw, c.env, c.req.param("token")));
routes.post(`${HOST_EVENT_BASE_PATH}/invite-only`, ownedEventGate(), (c) => setInviteOnly(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/invites`, ownedEventGate(), (c) => addInvite(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/invites/resend`, ownedEventGate(), (c) => resendInvite(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/invites/remove`, ownedEventGate(), (c) => removeInvite(c.req.raw, c.env, c.var.event));

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { location, ...headers } });
}

async function emailField(request: Request): Promise<string> {
  const form = await request.formData().catch(() => null);
  return String(form?.get("email") ?? "").trim().toLowerCase();
}

async function setInviteOnly(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const inviteOnly = form.get("invite_only") === "1" ? 1 : 0;
  if (inviteOnly === 1 && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await saveInviteOnly(env, event.id, inviteOnly);
  return backToHostPage(request, event.id);
}

function sendInviteEmail(env: Env, event: { name: string; site_origin: string | null; site_theme: SiteTheme | null }, guestEmail: string, inviteToken: string): Promise<boolean> {
  const eventName = event.name;
  const link = `${originFor(event)}/i/${inviteToken}`;
  const intro = `You’re invited to the photo event "${eventName}". Open your personal link to view and add photos.`;
  return sendEmail(env, "invite", {
    to: guestEmail,
    subject: `You’re invited to ${eventName}`,
    ...emailBody({
      preheader: `Open the link to add your photos to ${eventName}`,
      eventName,
      company: emailCompany(event),
      paragraphs: [intro, `You got this because the host of “${eventName}” added your email to the guest list.`, "This link is only for you. Please don’t share it."],
      button: { label: "Open the event", url: link },
    }),
  });
}

async function addInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (!hasPaidFeatures(event.plan)) return paidPlanOnly();
  const guestEmail = await emailField(request);
  const isValidEmail = guestEmail.length <= INVITE_EMAIL_MAX && EMAIL_PATTERN.test(guestEmail);
  if (!isValidEmail) return badRequest("Enter a valid email address.");
  const cap = GUEST_LIMITS[event.plan] ?? INVITES_MAX;
  const invite = await inviteGuest(env, event.id, guestEmail, event.host_email, cap);
  if (!invite) return badRequest(`This event can have ${cap} invited guests. Remove one to invite someone else.`, 409);
  if (!invite.isNew) return backToHostPage(request, event.id);
  return emailInvite(request, env, event, guestEmail, invite);
}

async function resendInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (!hasPaidFeatures(event.plan)) return paidPlanOnly();
  const guestEmail = await emailField(request);
  const inviteToken = await findInviteToken(env, event.id, guestEmail);
  if (inviteToken === null) return notFound();
  const mayEmail = await claimInviteEmail(env, event.host_email, guestEmail, Date.now());
  return emailInvite(request, env, event, guestEmail, { token: inviteToken, mayEmail });
}

// The guest is on the list by now, so a refusal says so and points at Resend.
async function emailInvite(request: Request, env: Env, event: OwnedEvent, guestEmail: string, invite: { token: string; mayEmail: boolean }): Promise<Response> {
  if (!invite.mayEmail) return badRequest(`${guestEmail} is on the guest list, but too many invitations have gone out for now. In an hour, reload the page and press Resend beside their address.`, 429);
  const sent = await sendInviteEmail(env, event, guestEmail, invite.token);
  if (!sent) return badRequest(`${guestEmail} is on the guest list, but we couldn’t send the email. Reload the page, then press Resend beside their address.`, 502);
  return backToHostPage(request, event.id);
}

async function removeInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const guestEmail = await emailField(request);
  const removed = await removeGuest(env, event.id, guestEmail);
  return removed ? backToHostPage(request, event.id) : notFound();
}

// Opening a personal link is the only sign-in on an invite-only event.
async function openInvite(env: Env, inviteToken: string): Promise<Response> {
  const shareToken = await findInvitedEventToken(env, inviteToken);
  if (shareToken === null) return notFound();
  const cookie = `${INVITE_COOKIE}=${inviteToken}; Path=/e/${shareToken}; Max-Age=${INVITE_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
  return redirect(`/e/${shareToken}`, { "set-cookie": cookie });
}

// Answers the same for every address, so the page never reveals who is invited.
async function requestInviteLink(request: Request, env: Env, shareToken: string): Promise<Response> {
  const [event, gateEvent] = await Promise.all([findLiveInviteOnlyEvent(env, shareToken), findInviteOnlyEvent(env, shareToken)]);
  if (!event) return notFound();
  const guestEmail = await emailField(request);
  const inviteToken = await findInviteToken(env, event.id, guestEmail);
  const siteTheme = gateEvent?.site_theme ?? null;
  const now = Date.now();
  const mayAsk = await claimLinkRequest(env, request.headers.get("cf-connecting-ip") ?? "unknown", now);
  if (!mayAsk) return emailPage("Too many tries", "Wait an hour, then ask for your link again.", siteTheme, `/e/${shareToken}`, 429);
  const mayEmail = inviteToken !== null && (await claimInviteEmail(env, null, guestEmail, now));
  if (mayEmail) await sendInviteEmail(env, { ...event, site_theme: siteTheme }, guestEmail, inviteToken).catch(() => false);
  return emailPage("Check your email", "If that address is invited, we’ve sent it a personal link.", siteTheme, `/e/${shareToken}`);
}
