import { Hono, type Context } from "hono";
import { INVITE_COOKIE, eventGate } from "../../core/access";
import { getCookie, guestId } from "../../core/event";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { hostPagePath } from "../../core/host-pages";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { guestIcon } from "../../core/layout";
import type { OpenEvent } from "../../core/queries";
import type { NotificationStatus } from "./protocol";
import { readPushKey } from "./keys";
import { sendPush } from "./push";
import { hasSubscription, removeGuestSubscription, removeSubscription, renewGuestSubscription, saveGuestSubscription, saveSubscription, type GuestAccess } from "./queries";
import { parseDevice, parseSubscription } from "./subscription";

export const routes = new Hono<AppEnv>();

const INVALID = "Invalid subscription.";
const UNREACHABLE = "This device couldn’t be reached.";
const NOT_A_GUEST = "Open the event page first.";
const ICON_PATH = "/icon-180.png";
const IS_ON = "Notifications are on. We’ll tell you when photos arrive.";

const readJson = (c: Context): Promise<unknown> => c.req.json().catch(() => null);

routes.post(`${HOST_EVENT_BASE_PATH}/notifications`, ownedEventGate(), async (c) => turnOn(await readJson(c), c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/notifications/status`, ownedEventGate(), async (c) => status(await readJson(c), c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/notifications/off`, ownedEventGate(), async (c) => turnOff(await readJson(c), c.env, c.var.event));
routes.post(`${EVENT_BASE_PATH}/notifications`, eventGate(), async (c) => turnOnGuest(c.req.raw, await readJson(c), c.env, c.var.event));
routes.post(`${EVENT_BASE_PATH}/notifications/status`, eventGate(), async (c) => guestStatus(c.req.raw, await readJson(c), c.env, c.var.event));
routes.post(`${EVENT_BASE_PATH}/notifications/off`, eventGate(), async (c) => turnOffGuest(await readJson(c), c.env, c.var.event));

// Sends a first notification before saving, so "On" always means this device can be reached.
async function turnOn(body: unknown, env: Env, event: OwnedEvent): Promise<Response> {
  const key = await readPushKey(env);
  if (!key) return notFound();
  const subscription = await parseSubscription(body);
  if (!subscription) return badRequest(INVALID);
  const result = await sendPush(key, subscription, {
    title: event.name,
    body: IS_ON,
    url: hostPagePath(event.id, "share"),
    tag: `event-${event.id}`,
  });
  if (result !== "sent") return badRequest(UNREACHABLE, 502);
  await saveSubscription(env, event.id, event.signed_in_email, subscription, Date.now());
  return new Response(null, { status: 204 });
}

async function status(body: unknown, env: Env, event: OwnedEvent): Promise<Response> {
  const key = await readPushKey(env);
  const endpoint = parseDevice(body);
  const isOn = endpoint !== null && (await hasSubscription(env, event.id, event.signed_in_email, endpoint));
  const answer: NotificationStatus = { publicKey: key?.publicKey ?? null, isOn };
  return Response.json(answer);
}

async function turnOff(body: unknown, env: Env, event: OwnedEvent): Promise<Response> {
  const endpoint = parseDevice(body);
  if (!endpoint) return badRequest(INVALID);
  await removeSubscription(env, event.id, endpoint);
  return new Response(null, { status: 204 });
}

function guestAccess(request: Request, event: OpenEvent): GuestAccess | null {
  const id = guestId(request, event.share_token);
  return id ? { guestId: id, inviteCookie: getCookie(request, INVITE_COOKIE) } : null;
}

async function turnOnGuest(request: Request, body: unknown, env: Env, event: OpenEvent): Promise<Response> {
  const key = await readPushKey(env);
  if (!key) return notFound();
  const access = guestAccess(request, event);
  if (!access) return badRequest(NOT_A_GUEST, 403);
  const subscription = await parseSubscription(body);
  if (!subscription) return badRequest(INVALID);
  const icon = event.site_id === null ? ICON_PATH : guestIcon(event.site_theme);
  const result = await sendPush(key, subscription, { title: event.name, body: IS_ON, url: `/e/${event.share_token}`, tag: `event-${event.share_token}`, icon });
  if (result !== "sent") return badRequest(UNREACHABLE, 502);
  await saveGuestSubscription(env, event.id, access, icon, subscription, Date.now());
  return new Response(null, { status: 204 });
}

async function guestStatus(request: Request, body: unknown, env: Env, event: OpenEvent): Promise<Response> {
  const access = guestAccess(request, event);
  if (!access) return badRequest(NOT_A_GUEST, 403);
  const key = await readPushKey(env);
  const endpoint = parseDevice(body);
  const isOn = endpoint !== null && (await renewGuestSubscription(env, event.id, access, endpoint));
  const answer: NotificationStatus = { publicKey: key?.publicKey ?? null, isOn };
  return Response.json(answer);
}

async function turnOffGuest(body: unknown, env: Env, event: OpenEvent): Promise<Response> {
  const endpoint = parseDevice(body);
  if (!endpoint) return badRequest(INVALID);
  await removeGuestSubscription(env, event.id, endpoint);
  return new Response(null, { status: 204 });
}
