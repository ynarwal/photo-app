import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { badRequest } from "../../core/html";
import { isWrapper } from "../../core/layout";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { saveWrapper } from "./queries";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

routes.post("/wrapper", ownedEventGate(), (c) => setWrapper(c.req.raw, c.env, c.var.event));

async function setWrapper(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (event.site_id !== null) return badRequest("A company event wears its company's colours.");
  if (!hasPaidFeatures(event.plan)) return badRequest("The colour comes with a paid plan.", 403);
  const form = await request.formData().catch(() => null);
  const wrapper = form?.get("wrapper");
  if (!isWrapper(wrapper)) return badRequest("Choose one of the colours.");
  await saveWrapper(env, event.id, wrapper);
  return backToHostPage(request, event.id);
}
