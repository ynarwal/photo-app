import { Hono } from "hono";
import type { AppEnv, AssistantCards } from "../../core/feature";
import { keepOutOfCache } from "../../core/html";
import { sessionEmail } from "../../core/host-session";
import { findHostEvents } from "../../core/queries";
import { findPackCredits, findUnusedGifts, prepaidLine } from "../plans";
import { findMemberSites, insertEvent, type MemberSite } from "./queries";
import { EVENT_NAME_MAX, PERSONAL, newEventPage } from "./new-event";
import { hostHomePage } from "./views";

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
  const [events, credits, gifts, sites] = await Promise.all([findHostEvents(env, email), findPackCredits(env, email), findUnusedGifts(env, email), findMemberSites(env, email)]);
  const page = await hostHomePage({ email, events, assistants: assistantCards.map((card) => card.forNewEvent(env)), prepaidLeft: prepaidLine(credits.sizes.map(({ tier, left }) => ({ guests: tier.guests, left }))), gifts, sites });
  keepOutOfCache(page);
  return page;
}

async function newEventForm(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL(`/login?next=${encodeURIComponent("/host/new")}`, request.url).href, 302);
  return newEventPage({ sites: await findMemberSites(env, email) });
}

// A missing choice is a personal event, as for a host in no company. A company the host isn't a member of is refused.
function chosenSite(posted: unknown, sites: MemberSite[]): MemberSite | null | "refused" {
  if (posted === null || posted === PERSONAL) return null;
  return sites.find((site) => String(site.id) === posted) ?? "refused";
}

async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return toLogin(request);
  const [form, sites] = await Promise.all([request.formData(), findMemberSites(env, email)]);
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const site = chosenSite(form.get("site"), sites);
  const values = { name, date, site: site === null || site === "refused" ? PERSONAL : String(site.id) };
  const refuse = (error: string, field: "name" | "date" | "site" = "name") => newEventPage({ error, values, field, sites, status: 400 });
  if (!name) return refuse("Please enter an event name.");
  if (name.length > EVENT_NAME_MAX) return refuse(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  if (!date) return refuse("Please choose the event date.", "date");
  if (!isRealDate(date)) return refuse("Please enter a valid event date.", "date");
  if (site === "refused") return refuse("You’re not a member of that company, so the event can only be personal.", "site");

  const id = await insertEvent(env, email, name, date, form.get("mode") === "just-me", site);
  const flash = `event_created=1; Path=/host/events/${id}; Max-Age=60; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}`, "set-cookie": flash } });
}
