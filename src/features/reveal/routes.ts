import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { badRequest } from "../../core/html";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { Reveal } from "../../core/reveal";
import { hasPaidFeatures, paidPlanOnly } from "../../core/event";
import { saveReveal } from "./queries";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

routes.post("/reveal", ownedEventGate(), (c) => setReveal(c.req.raw, c.env, c.var.event));

function parseRevealForm(form: FormData): Reveal | null {
  const mode = form.get("reveal");
  if (mode === "now") return { mode: "now" };
  if (mode === "never") return { mode: "never" };
  if (mode !== "at") return null;
  const at = Number(form.get("reveal_at"));
  const isTime = Number.isSafeInteger(at) && at > 0;
  return isTime ? { mode: "at", at } : null;
}

async function setReveal(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const reveal = form ? parseRevealForm(form) : null;
  if (!reveal) return badRequest("Choose when guests see photos, and pick a date and time if you chose one.");
  if (reveal.mode !== "now" && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await saveReveal(env, event.id, reveal);
  return backToHostPage(request, event.id);
}
