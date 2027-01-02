import { Hono, type Context, type Next } from "hono";
import type { AppEnv, AssistantCards, HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import { emailBody, emailCompany, sendEmail } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { badRequest, formatEventDate, requestCountry, requestTimeZone } from "../../core/html";
import { renderPage } from "../../core/layout";
import { ownedEventGate, sessionEmail, type OwnedEvent } from "../../core/host-session";
import { backToHostPage, backToHostPageSaying, parseHostPage, type HostPage } from "../../core/host-pages";
import { PASSWORD_MAX, PASSWORD_MIN, hasPaidFeatures, hashPassword, newShareToken, paidPlanOnly, randomToken } from "../../core/event";
import { downloadLink, expiryDate } from "../expiry";
import { EVENT_NAME_MAX, parseNewDates } from "../host-home";
import { eventStats, type EventCounts } from "../stats";
import { CHECKLIST_ITEMS } from "./settings";
import { WELCOME_NOTE_MAX, WELCOME_SIGNATURE_MAX } from "./settings-forms";
import { HostEventPage } from "./views";
import { EditEvent } from "./edit-event";
import {
  clearPassword,
  coverPhotoChoices,
  loadPageData,
  replaceShareToken,
  saveApproval,
  saveChecklist,
  saveDetails,
  saveCommentsEnabled, saveJustMe, saveLikesEnabled,
  savePassword,
  saveCover,
  saveNote,
} from "./queries";

const COVER_PAGE_SIZE = 30;

export const routes = new Hono<AppEnv>();

routes.get("/", ownedEventGate(), (c) => renderHostEventPage(c.req.raw, c.env, c.var.event, c.var.hostEventPageParts, c.var.assistantCards));
routes.get("/:page{guest-page|settings|stats}", ownedEventGate(), (c) =>
  renderHostEventPage(c.req.raw, c.env, c.var.event, c.var.hostEventPageParts, c.var.assistantCards, parseHostPage(c.req.param("page"))),
);
routes.get("/edit", ownedEventGate(), (c) => editEvent(c.req.raw, c.env, c.var.event, c.var.hostEventPageParts));
routes.get("/upgrade", signInFromUpgradeLink, ownedEventGate(), (c) => renderHostEventPage(c.req.raw, c.env, c.var.event, c.var.hostEventPageParts, c.var.assistantCards));
routes.get("/cover-photos", ownedEventGate(), (c) => coverPhotos(c.req.raw, c.env, c.var.event));
routes.post("/details", ownedEventGate(), (c) => setDetails(c.req.raw, c.env, c.var.event));
routes.post("/welcome", ownedEventGate(), (c) => setWelcome(c.req.raw, c.env, c.var.event));
routes.post("/checklist", ownedEventGate(), (c) => setChecklist(c.req.raw, c.env, c.var.event));
routes.post("/likes", ownedEventGate(), (c) => setLikes(c.req.raw, c.env, c.var.event));
routes.post("/comments", ownedEventGate(), (c) => setComments(c.req.raw, c.env, c.var.event));
routes.post("/just-me", ownedEventGate(), (c) => setJustMe(c.req.raw, c.env, c.var.event));
routes.post("/approval", ownedEventGate(), (c) => setApproval(c.req.raw, c.env, c.var.event));
routes.post("/download-link", ownedEventGate(), (c) => emailDownloadLink(c.env, c.var.event));
routes.post("/password", ownedEventGate(), (c) => setPassword(c.req.raw, c.env, c.var.event));
routes.post("/revoke", ownedEventGate(), (c) => revokeLink(c.req.raw, c.env, c.var.event));

async function loadSpots(env: Env, event: OwnedEvent, parts: HostEventPageParts[]): Promise<{ lastPhotoAt: number | null; counts: EventCounts; storedPhotos: number; spots: HostEventPageSpots[] }> {
  const loads = parts.flatMap((part) => part.load?.(env, event) ?? []);
  const { lastPhotoAt, counts, storedPhotos, partResults } = await loadPageData(env, event, loads.map((load) => load.statement));
  const spots = loads.map((load, index) => {
    const result = partResults[index];
    if (!result) throw new Error("D1 batch returned fewer results than statements");
    return load.render(result);
  });
  return { lastPhotoAt, counts, storedPhotos, spots };
}

// Only a piece of a page, so a host who opens the address itself goes to the event.
async function editEvent(request: Request, env: Env, event: OwnedEvent, parts: HostEventPageParts[]): Promise<Response> {
  if (request.headers.get("sec-fetch-dest") === "document") return new Response(null, { status: 303, headers: { location: `/e/${event.share_token}` } });
  const { lastPhotoAt, storedPhotos, spots } = await loadSpots(env, event, parts);
  return renderPage(EditEvent({ event, hasPhotos: lastPhotoAt !== null, storedPhotos, url: new URL(request.url), country: requestCountry(request), parts, spots }));
}

export async function renderHostEventPage(
  request: Request,
  env: Env,
  event: OwnedEvent,
  parts: HostEventPageParts[],
  assistantCards: AssistantCards[] = [],
  page: HostPage = "share",
): Promise<Response> {
  const [{ lastPhotoAt, counts, storedPhotos, spots }, stats] = await Promise.all([loadSpots(env, event, parts), page === "stats" ? eventStats(env, event.id) : null]);
  const url = new URL(request.url);
  // Parts read the URL and country themselves, as plans does for the upgrade link, the return from Checkout and the currency.
  return renderPage(
    HostEventPage({
      event,
      page,
      counts,
      storedPhotos,
      stats,
      hasPhotos: lastPhotoAt !== null,
      lastPhotoAt,
      url,
      country: requestCountry(request),
      parts,
      spots,
      assistants: assistantCards.map((card) => card.forEvent(env, event)),
    }),
  );
}

// The limit emails link here, so a signed-out host signs in and comes back. Any id redirects, so nothing is revealed.
async function signInFromUpgradeLink(c: Context<AppEnv>, next: Next): Promise<void> {
  const path = new URL(c.req.url).pathname;
  const wasEncoded = c.req.path !== path;
  const isLink = c.req.method === "GET" && !wasEncoded;
  // The gate behind this one reads the session with the event, so asking after it costs no query.
  await next();
  const isSignedOut = isLink && (await sessionEmail(c.req.raw, c.env)) === null;
  if (isSignedOut) c.res = Response.redirect(new URL(`/login?next=${encodeURIComponent(path)}`, c.req.url).href, 302);
}

async function readSwitch(request: Request, field: string): Promise<0 | 1 | null> {
  const form = await request.formData().catch(() => null);
  if (!form) return null;
  return form.get(field) === "1" ? 1 : 0;
}

async function setJustMe(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const isOn = await readSwitch(request, "just_me");
  if (isOn === null) return badRequest("Invalid form.");
  await saveJustMe(env, event.id, isOn);
  return backToHostPage(request, event.id);
}

async function setLikes(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const isOn = await readSwitch(request, "likes");
  if (isOn === null) return badRequest("Invalid form.");
  await saveLikesEnabled(env, event.id, isOn);
  return backToHostPage(request, event.id);
}

async function setComments(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const isOn = await readSwitch(request, "comments");
  if (isOn === null) return badRequest("Invalid form.");
  await saveCommentsEnabled(env, event.id, isOn);
  return backToHostPage(request, event.id);
}

async function setApproval(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const required = await readSwitch(request, "approval");
  if (required === null) return badRequest("Invalid form.");
  if (required === 1 && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await saveApproval(env, event.id, required);
  return backToHostPage(request, event.id);
}

async function coverPhotos(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const offset = Math.max(0, Number.parseInt(new URL(request.url).searchParams.get("offset") ?? "0", 10) || 0);
  const photos = await coverPhotoChoices(env, event.id, COVER_PAGE_SIZE + 1, offset);
  const page = photos.slice(0, COVER_PAGE_SIZE);
  return Response.json({ ids: page.map((photo) => photo.id), names: page.map((photo) => photo.guest_name), more: photos.length > COVER_PAGE_SIZE });
}

async function setDetails(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const name = String(form.get("name") ?? "").trim();
  const dates = parseNewDates(event, String(form.get("date") ?? "").trim(), String(form.get("end_date") ?? "").trim());
  if (!name) return badRequest("Please enter an event name.");
  if (name.length > EVENT_NAME_MAX) return badRequest(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  if ("error" in dates) return badRequest(dates.error);
  const expiresAt = await saveDetails(env, event.id, name, dates, requestTimeZone(request));
  const newExpiry = expiresAt === null ? null : expiryDate({ ...event, expires_at: expiresAt });
  if (newExpiry === null || newExpiry === expiryDate(event)) return backToHostPage(request, event.id, "details");
  const keptUntil = formatEventDate(newExpiry);
  return backToHostPageSaying(request, event.id, `Saved. Photos are now kept until ${keptUntil}.`, "details");
}

async function setChecklist(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const item = CHECKLIST_ITEMS.find((candidate) => candidate.key === form.get("item") && !candidate.auto);
  if (!item) return badRequest("Unknown checklist item.");
  const others = event.checklist_done.split(",").filter((key) => key !== "" && key !== item.key);
  const next = form.get("done") === "1" ? [...others, item.key] : others;
  await saveChecklist(env, event.id, next.join(","));
  return backToHostPage(request, event.id);
}

// Edit event saves the note and the cover from two sheets, so a form changes only what it sends.
async function setWelcome(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const note = String(form.get("note") ?? "").trim();
  if ([...note].length > WELCOME_NOTE_MAX) return badRequest(`The welcome note must be ${WELCOME_NOTE_MAX} characters or fewer.`);
  const signature = String(form.get("signature") ?? "").trim();
  if ([...signature].length > WELCOME_SIGNATURE_MAX) return badRequest(`The signature must be ${WELCOME_SIGNATURE_MAX} characters or fewer.`);
  if (form.has("note")) await saveNote(env, event.id, note || null, signature || null);
  if (form.has("cover")) await saveCover(env, event.id, String(form.get("cover")));
  return backToHostPage(request, event.id);
}

async function setPassword(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  if (form.get("protect") !== "1") {
    await clearPassword(env, event.id);
    return backToHostPage(request, event.id);
  }
  const password = String(form.get("password") ?? "");
  if (password.length === 0) return backToHostPage(request, event.id);
  if (!hasPaidFeatures(event.plan)) return paidPlanOnly();
  if (password.length < PASSWORD_MIN) return badRequest(`The password must be at least ${PASSWORD_MIN} characters.`);
  if (password.length > PASSWORD_MAX) return badRequest(`The password must be ${PASSWORD_MAX} characters or fewer.`);
  const salt = randomToken();
  await savePassword(env, event.id, await hashPassword(password, salt), salt);
  return backToHostPage(request, event.id);
}

async function emailDownloadLink(env: Env, event: OwnedEvent): Promise<Response> {
  const link = await downloadLink(env, event);
  const cover = await findEmailCover(env, event.id);
  const sent = await sendEmail(env, "download-link", {
    to: event.signed_in_email,
    subject: `Download all photos from ${event.name}`,
    ...emailBody({
      preheader: `Download all photos from ${event.name}`,
      eventName: event.name,
      company: emailCompany(event),
      cover,
      paragraphs: [
        `Download every photo from "${event.name}" as a zip:`,
        "The link works until the event expires and its photos are deleted, or until you revoke the event’s link, set a password or make it invite-only. Anyone with the link can download the photos, so keep it to yourself.",
      ],
      button: { label: "Download a zip", url: link },
    }),
  });
  if (!sent) return badRequest("We couldn’t send the email. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

async function revokeLink(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  await replaceShareToken(env, event.id, newShareToken());
  return backToHostPage(request, event.id, "revoke");
}
