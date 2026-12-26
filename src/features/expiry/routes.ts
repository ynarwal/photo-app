import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { OpenEvent } from "../../core/queries";
import { canExtend, guestId } from "../../core/event";
import { EMAIL_PATTERN } from "../../core/email";
import { badRequest, notFound, safeHtml } from "../../core/html";
import { renderAuthPage } from "../../core/layout";
import { companyFor } from "../../core/site";
import { addSubscriber, deleteEvent, extendLifetime, removeSubscriber } from "./queries";
import { backToHostPage, CONFIRM_NAME_FIELD, isNameTyped } from "../../core/host-pages";

const DIGEST_MAX_SUBSCRIBERS = 200;

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/extend`, ownedEventGate(), (c) => extendEvent(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/delete`, ownedEventGate(), async (c) => deleteOwnedEvent(c.env, c.var.event, typedName(await c.req.parseBody().catch(() => ({})))));
routes.post(`${EVENT_BASE_PATH}/digest`, eventGate(), (c) => subscribeDigest(c.req.raw, c.env, c.var.event));
routes.on(["GET", "POST"], "/unsubscribe/:token{[0-9a-f]{32}}", (c) => {
  // Hono also routes HEAD and percent-decoded paths here; they have always got 404.
  const isHead = c.req.method === "HEAD";
  const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
  if (isHead || wasEncoded) return notFound();
  return unsubscribeDigest(c.env, c.req.param("token"), c.req.raw);
});

async function extendEvent(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (event.extended) return badRequest("This event has already been extended once.", 409);
  if (!canExtend(event)) return badRequest("A free event can’t be extended. Upgrade it first.", 403);
  await extendLifetime(env, event.id);
  return backToHostPage(request, event.id, "extend");
}

function typedName(body: Record<string, unknown>): string {
  const typed = body[CONFIRM_NAME_FIELD];
  return typeof typed === "string" ? typed : "";
}

async function deleteOwnedEvent(env: Env, event: OwnedEvent, typed: string): Promise<Response> {
  if (!isNameTyped(typed, event.name)) return badRequest("Type the event’s name to delete it.");
  await deleteEvent(env, event.id);
  return new Response(null, { status: 303, headers: { location: "/host", "set-cookie": "event_deleted=1; Path=/host; Max-Age=60; Secure; SameSite=Lax" } });
}

async function subscribeDigest(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "email" in data ? data.email : null;
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return badRequest("Enter a valid email address.");
  const isAdded = await addSubscriber(env, event.id, email, guestId(request, event.share_token), DIGEST_MAX_SUBSCRIBERS);
  return isAdded ? new Response(null, { status: 204 }) : badRequest("Too many subscribers for this event.", 429);
}

async function unsubscribeDigest(env: Env, token: string, request: Request): Promise<Response> {
  await removeSubscriber(env, token);
  const company = await companyFor(request, env);
  return renderAuthPage("Unsubscribed", "You’re unsubscribed", "You won’t get any more photo emails for this event.", safeHtml``, company);
}
