import { Hono } from "hono";
import type { AppEnv, AssistantCards } from "../../core/feature";
import { sessionEmail } from "../../core/host-session";
import { findHostEvents } from "../../core/queries";
import { findPackCredits, findUnusedGifts } from "../plans";
import { insertEvent } from "./queries";
import { EVENT_NAME_MAX, hostHomePage, newEventPage } from "./views";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const routes = new Hono<AppEnv>();

routes.get("/", (c) => hostHome(c.req.raw, c.env, c.var.assistantCards));
routes.get("/new", (c) => newEventForm(c.req.raw, c.env));
routes.post("/", (c) => createEvent(c.req.raw, c.env));

export function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

function toLogin(request: Request): Response {
  return Response.redirect(new URL("/login", request.url).href, 302);
}

async function hostHome(request: Request, env: Env, assistantCards: AssistantCards[]): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return toLogin(request);
  const [events, credits, gifts] = await Promise.all([findHostEvents(env, email), findPackCredits(env, email), findUnusedGifts(env, email)]);
  return hostHomePage({ email, events, assistants: assistantCards.map((card) => card.forNewEvent(env)), prepaidLeft: credits.left, gifts });
}

async function newEventForm(request: Request, env: Env): Promise<Response> {
  if (!(await sessionEmail(request, env))) return toLogin(request);
  return newEventPage();
}

async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return toLogin(request);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const values = { name, date };
  if (!name) return newEventPage("Please enter an event name.", values, 400);
  if (name.length > EVENT_NAME_MAX) {
    return newEventPage(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`, values, 400);
  }
  if (!date) return newEventPage("Please choose the event date.", values, 400, "date");
  if (!isRealDate(date)) return newEventPage("Please enter a valid event date.", values, 400, "date");

  const id = await insertEvent(env, email, name, date, form.get("mode") === "just-me");
  const flash = `event_created=1; Path=/host/events/${id}; Max-Age=60; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}`, "set-cookie": flash } });
}
