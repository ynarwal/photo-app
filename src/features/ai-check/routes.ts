import { Hono } from "hono";
import { hasPaidFeatures, paidPlanOnly } from "../../core/event";
import type { AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest } from "../../core/html";
import { saveFlagPhotos } from "./queries";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

async function readSwitch(request: Request): Promise<boolean | null> {
  const form = await request.formData().catch(() => null);
  return form ? form.get("flag_photos") === "1" : null;
}

routes.post("/flag-photos", ownedEventGate(), (c) => setFlagPhotos(c.req.raw, c.env, c.var.event));

async function setFlagPhotos(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const enabled = await readSwitch(request);
  if (enabled === null) return badRequest("Invalid form.");
  if (enabled && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await saveFlagPhotos(env, event.id, enabled);
  return backToHostPage(request, event.id);
}
