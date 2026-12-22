import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { actingName, ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { OpenEvent } from "../../core/queries";
import { guestId } from "../../core/event";
import { badRequest, notFound } from "../../core/html";
import { renderPage } from "../../core/layout";
import { guestFaces, guestFacesStatement, hasFacesEnabled, saveFaceOptin, saveFaces } from "./queries";
import { FacesTabParts } from "./views";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/faces`, ownedEventGate(), (c) => setFaces(c.req.raw, c.env, c.var.event));
routes.get(`${EVENT_BASE_PATH}/faces`, eventGate(), (c) => facesTab(c.req.raw, c.env, c.var.event));
routes.post(`${EVENT_BASE_PATH}/faces`, eventGate(), (c) => setGuestFaces(c.req.raw, c.env, c.var.event));

async function setFaces(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  await saveFaces(env, event.id, form.get("faces") === "1" ? 1 : 0);
  return backToHostPage(request, event.id);
}

// The tab and its section for a guest who gave their name after the page loaded.
async function facesTab(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const gid = guestId(request, event.share_token) ?? "";
  const { enabled, opted } = guestFaces(await guestFacesStatement(env, event.id, gid).run());
  if (!enabled || event.just_me === 1) return notFound();
  if (!(await actingName(request, env, event))) return badRequest("Enter your name first.", 403);
  return renderPage(FacesTabParts({ token: event.share_token, eventId: event.id, opted }));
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
