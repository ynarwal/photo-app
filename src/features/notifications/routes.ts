import { Hono, type Context } from "hono";
import type { AppEnv } from "../../core/feature";
import { hostPagePath } from "../../core/host-pages";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import type { NotificationStatus } from "./protocol";
import { readPushKey } from "./keys";
import { sendPush } from "./push";
import { hasSubscription, removeSubscription, saveSubscription } from "./queries";
import { parseDevice, parseSubscription } from "./subscription";

export const routes = new Hono<AppEnv>();

const INVALID = "Invalid subscription.";

const readJson = (c: Context): Promise<unknown> => c.req.json().catch(() => null);

routes.post("/notifications", ownedEventGate(), async (c) => turnOn(await readJson(c), c.env, c.var.event));
routes.post("/notifications/status", ownedEventGate(), async (c) => status(await readJson(c), c.env, c.var.event));
routes.post("/notifications/off", ownedEventGate(), async (c) => turnOff(await readJson(c), c.env, c.var.event));

// Sends a first notification before saving, so "On" always means this device can be reached.
async function turnOn(body: unknown, env: Env, event: OwnedEvent): Promise<Response> {
  const key = await readPushKey(env);
  if (!key) return notFound();
  const subscription = await parseSubscription(body);
  if (!subscription) return badRequest(INVALID);
  const result = await sendPush(key, subscription, {
    title: event.name,
    body: "Notifications are on. We’ll tell you when photos arrive.",
    url: hostPagePath(event.id, "share"),
    tag: `event-${event.id}`,
  });
  if (result !== "sent") return badRequest("This device couldn’t be reached.", 502);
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
