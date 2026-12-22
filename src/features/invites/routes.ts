import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { INVITE_COOKIE, inviteLinkGate } from "../../core/access";
import { EMAIL_PATTERN, emailBody, emailCompany, sendEmail } from "../../core/email";
import type { SiteTheme } from "../../core/theme";
import { badRequest, notFound } from "../../core/html";
import { originFor } from "../../core/site";
import { findInviteOnlyEvent } from "../../core/queries";
import { hasPaidFeatures, paidPlanOnly } from "../../core/event";
import { findInviteToken, findInvitedEventToken, findLiveInviteOnlyEvent, inviteGuest, removeGuest, saveInviteOnly } from "./queries";
import { emailPage } from "./views";
import { backToHostPage } from "../../core/host-pages";

const INVITE_COOKIE_TTL_S = 90 * 24 * 60 * 60;
const INVITE_EMAIL_MAX = 254;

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
routes.post(`${HOST_EVENT_BASE_PATH}/invites/remove`, ownedEventGate(), (c) => removeInvite(c.req.raw, c.env, c.var.event));

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 303, headers: { location, ...headers } });
}

async function setInviteOnly(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const inviteOnly = form.get("invite_only") === "1" ? 1 : 0;
  if (inviteOnly === 1 && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await saveInviteOnly(env, event.id, inviteOnly);
  return backToHostPage(request, event.id);
}

function sendInviteEmail(env: Env, event: { name: string; wrapper: string; site_origin: string | null; site_theme: SiteTheme | null }, guestEmail: string, inviteToken: string): Promise<boolean> {
  const eventName = event.name;
  const link = `${originFor(event)}/i/${inviteToken}`;
  const intro = `You’re invited to the photo event "${eventName}". Open your personal link to view and add photos.`;
  return sendEmail(env, "invite", {
    to: guestEmail,
    subject: `You’re invited to ${eventName}`,
    ...emailBody({
      preheader: `Open the link to add your photos to ${eventName}`,
      eventName,
      wrapper: event.wrapper,
      company: emailCompany(event),
      paragraphs: [intro, `You got this because the host of “${eventName}” added your email to the guest list.`, "This link is only for you. Please don’t share it."],
      button: { label: "Open the event", url: link },
    }),
  });
}

async function addInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (!hasPaidFeatures(event.plan)) return paidPlanOnly();
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const isValidEmail = guestEmail.length <= INVITE_EMAIL_MAX && EMAIL_PATTERN.test(guestEmail);
  if (!isValidEmail) return badRequest("Enter a valid email address.");
  const inviteToken = await inviteGuest(env, event.id, guestEmail);
  const sent = await sendInviteEmail(env, event, guestEmail, inviteToken);
  if (!sent) return badRequest("We couldn’t send the invitation. Please try again.", 502);
  return backToHostPage(request, event.id);
}

async function removeInvite(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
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
  const form = await request.formData().catch(() => null);
  const guestEmail = String(form?.get("email") ?? "").trim().toLowerCase();
  const inviteToken = await findInviteToken(env, event.id, guestEmail);
  const siteTheme = gateEvent?.site_theme ?? null;
  if (inviteToken !== null) await sendInviteEmail(env, { ...event, site_theme: siteTheme }, guestEmail, inviteToken).catch(() => false);
  return emailPage("Check your email", "If that address is invited, we’ve sent it a personal link.", siteTheme);
}
