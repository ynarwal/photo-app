import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { OpenEvent } from "../../core/queries";
import { guestId } from "../../core/event";
import { badRequest, notFound } from "../../core/html";
import { renderPage } from "../../core/layout";
import { FaceTestPage } from "./views";
import { hasFacesEnabled, saveFaceOptin, saveFaces } from "./queries";

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/faces`, ownedEventGate(), (c) => setFaces(c.req.raw, c.env, c.var.event));
routes.get(`${HOST_EVENT_BASE_PATH}/face-test`, ownedEventGate(), (c) => renderPage(FaceTestPage({ event: c.var.event })));
routes.post(`${EVENT_BASE_PATH}/faces`, eventGate(), (c) => setGuestFaces(c.req.raw, c.env, c.var.event));

async function setFaces(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  await saveFaces(env, event.id, form.get("faces") === "1" ? 1 : 0);
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

async function setGuestFaces(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  if (!(await hasFacesEnabled(env, event.id))) return notFound();
  const gid = guestId(request, event.share_token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  await saveFaceOptin(env, event.id, gid, optin);
  return new Response(null, { status: 204 });
}
