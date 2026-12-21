import { Hono } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { hasPaidFeatures, newShareToken } from "../../core/event";
import { badRequest, notFound } from "../../core/html";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { OpenEvent } from "../../core/queries";
import { readLogo, removeLogo, saveLogo } from "./queries";
import { LOGO_MAX_BYTES, LOGO_TYPES } from "./views";

const FORM_OVERHEAD_BYTES = 64 * 1024;

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/logo`, ownedEventGate(), (c) => uploadLogo(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/logo/remove`, ownedEventGate(), async (c) => {
  await removeLogo(c.env, c.var.event.id, c.var.event.logo);
  return backToEvent(c.var.event);
});
routes.get(`${EVENT_BASE_PATH}/logo/:logo{[0-9a-f]{32}}`, eventGate(), (c) => logoFile(c.env, c.var.event, c.req.param("logo")));

function backToEvent(event: OwnedEvent): Response {
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

async function uploadLogo(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (event.site_id !== null) return badRequest("A company event shows its company's logo.");
  if (!hasPaidFeatures(event.plan)) return badRequest("A logo comes with a paid plan.", 403);
  const file = await parseLogoUpload(request);
  if (file instanceof Response) return file;
  await saveLogo(env, event.id, event.logo, newShareToken(), file);
  return backToEvent(event);
}

async function logoFile(env: Env, event: OpenEvent, logo: string): Promise<Response> {
  const object = await readLogo(env, event.id, logo);
  return object ? logoResponse(object) : notFound();
}

// The image in the form's logo field, or the refusal to send back.
export async function parseLogoUpload(request: Request): Promise<File | Response> {
  const declaredBytes = Number(request.headers.get("content-length"));
  const tooBig = `The logo must be under ${LOGO_MAX_BYTES / 1024 / 1024} MB.`;
  if (declaredBytes > LOGO_MAX_BYTES + FORM_OVERHEAD_BYTES) return badRequest(tooBig, 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get("logo");
  const isImage = file instanceof File && LOGO_TYPES.includes(file.type);
  if (!isImage) return badRequest("Choose a PNG, JPEG, WebP or GIF image.", 415);
  if (file.size === 0 || file.size > LOGO_MAX_BYTES) return badRequest(tooBig, 413);
  return file;
}

export function logoResponse(object: R2ObjectBody): Response {
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      etag: object.httpEtag,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, noimageindex",
    },
  });
}
