import { FROM_ADDRESS } from "./core/email";
import { badRequest } from "./core/html";
import type { OwnedEvent } from "./core/host-session";
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, newShareToken, randomToken } from "./core/event";
import { downloadLink } from "./expiry";
import { EVENT_NAME_MAX, isRealDate } from "./host-new-event";
import { hasPaidFeatures, paidPlanOnly } from "./plans";

export const DETAILS_PATH_PATTERN = /^\/host\/events\/(\d+)\/details$/;
export const WELCOME_PATH_PATTERN = /^\/host\/events\/(\d+)\/welcome$/;
export const CHECKLIST_PATH_PATTERN = /^\/host\/events\/(\d+)\/checklist$/;
export const CHECKLIST_ITEMS = [
  { key: "note", label: "Add a welcome note", auto: true },
  { key: "kit", label: "Print the kit", auto: false },
  { key: "invite", label: "Send the invite message", auto: false },
  { key: "upload", label: "Try an upload", auto: true },
  { key: "slideshow", label: "Test the slideshow on the venue screen", auto: false },
] as const;
export const WELCOME_NOTE_MAX = 280;
export const WELCOME_SIGNATURE_MAX = 40;
export const COVER_PHOTOS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cover-photos$/;
const COVER_PAGE_SIZE = 30;
export const JUST_ME_PATH_PATTERN = /^\/host\/events\/(\d+)\/just-me$/;
export const APPROVAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/approval$/;
export const DOWNLOAD_LINK_PATH_PATTERN = /^\/host\/events\/(\d+)\/download-link$/;
export const HOST_PASSWORD_PATH_PATTERN = /^\/host\/events\/(\d+)\/password$/;

export const FACES_PATH_PATTERN = /^\/host\/events\/(\d+)\/faces$/;

export async function setFaces(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const enabled = form.get("faces") === "1" ? 1 : 0;
  await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ?").bind(enabled, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function setJustMe(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const justMe = form.get("just_me") === "1" ? 1 : 0;
  await env.DB.prepare("UPDATE events SET just_me = ? WHERE id = ?").bind(justMe, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function setApproval(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const required = form.get("approval") === "1" ? 1 : 0;
  if (required === 1 && !hasPaidFeatures(event.plan)) return paidPlanOnly();
  await env.DB.prepare("UPDATE events SET approval_required = ? WHERE id = ?").bind(required, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function coverPhotos(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const offset = Math.max(0, Number.parseInt(new URL(request.url).searchParams.get("offset") ?? "0", 10) || 0);
  const rows = (
    await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 AND held = 0 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?")
      .bind(event.id, COVER_PAGE_SIZE + 1, offset)
      .all<{ id: string }>()
  ).results;
  return Response.json({ ids: rows.slice(0, COVER_PAGE_SIZE).map((r) => r.id), more: rows.length > COVER_PAGE_SIZE });
}

export async function setDetails(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  if (!name) return badRequest("Please enter an event name.");
  if (name.length > EVENT_NAME_MAX) return badRequest(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  if (!isRealDate(date)) return badRequest("Please enter a valid event date.");
  await env.DB.prepare("UPDATE events SET name = ?, event_date = ? WHERE id = ?").bind(name, date, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function setChecklist(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const item = CHECKLIST_ITEMS.find((candidate) => candidate.key === form.get("item") && !candidate.auto);
  if (!item) return badRequest("Unknown checklist item.");
  const others = event.checklist_done.split(",").filter((key) => key !== "" && key !== item.key);
  const next = form.get("done") === "1" ? [...others, item.key] : others;
  await env.DB.prepare("UPDATE events SET checklist_done = ? WHERE id = ?").bind(next.join(","), event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function setWelcome(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const note = String(form.get("note") ?? "").trim();
  if ([...note].length > WELCOME_NOTE_MAX) return badRequest(`The welcome note must be ${WELCOME_NOTE_MAX} characters or fewer.`);
  const signature = String(form.get("signature") ?? "").trim();
  if ([...signature].length > WELCOME_SIGNATURE_MAX) return badRequest(`The signature must be ${WELCOME_SIGNATURE_MAX} characters or fewer.`);
  const cover = String(form.get("cover") ?? "");
  await env.DB.prepare(
    `UPDATE events SET welcome_note = ?, welcome_signature = ?, cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id)
    WHERE id = ?`,
  )
    .bind(note || null, signature || null, cover, event.id)
    .run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

export async function setPassword(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const done = new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
  if (form.get("protect") !== "1") {
    await env.DB.prepare("UPDATE events SET password_hash = NULL, password_salt = NULL, password_version = password_version + 1 WHERE id = ?")
      .bind(event.id)
      .run();
    return done;
  }
  const password = String(form.get("password") ?? "");
  if (password.length === 0) return done;
  if (!hasPaidFeatures(event.plan)) return paidPlanOnly();
  if (password.length < PASSWORD_MIN) return badRequest(`The password must be at least ${PASSWORD_MIN} characters.`);
  if (password.length > PASSWORD_MAX) return badRequest(`The password must be ${PASSWORD_MAX} characters or fewer.`);
  const salt = randomToken();
  await env.DB.prepare("UPDATE events SET password_hash = ?, password_salt = ?, password_version = password_version + 1 WHERE id = ?")
    .bind(await hashPassword(password, salt), salt, event.id)
    .run();
  return done;
}

export async function emailDownloadLink(env: Env, event: OwnedEvent): Promise<Response> {
  const link = await downloadLink(env, event.id);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: event.host_email,
      subject: `Download all photos from ${event.name}`,
      text: `Download every photo from "${event.name}" as a zip:\n\n${link}\n\nThe link works until the event expires and its photos are deleted. Anyone with the link can download the photos, so keep it to yourself.`,
    }),
  });
  if (!sent.ok) return badRequest("We couldn’t send the email. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}?download=sent` } });
}

export const REVOKE_PATH_PATTERN = /^\/host\/events\/(\d+)\/revoke$/;

export async function revokeLink(env: Env, event: OwnedEvent): Promise<Response> {
  await env.DB.batch([
    env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(newShareToken(), event.id),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id = ?").bind(event.id),
  ]);
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}
