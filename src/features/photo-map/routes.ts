import { Hono } from "hono";
import { hasPaidFeatures, paidPlanOnly } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { isPhotoLocationOn } from "./flag";
import { savePhotoMap } from "./queries";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

async function readSwitch(request: Request): Promise<boolean | null> {
  const form = await request.formData().catch(() => null);
  return form ? form.get("photo_map") === "1" : null;
}

routes.post("/photo-map", ownedEventGate(), (c) => setPhotoMap(c.req.raw, c.env, c.var.event));

async function setPhotoMap(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const enabled = await readSwitch(request);
  if (enabled === null) return badRequest("Invalid form.");
  if (enabled && !isPhotoLocationOn(env)) return notFound();
  if (enabled && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await savePhotoMap(env, event.id, enabled);
  return backToHostPage(request, event.id);
}
