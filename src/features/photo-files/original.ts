import { guestId } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { badRequest, notFound } from "../../core/html";
import { directStorage, writeLink } from "./presign";
import { photoKeys, readOriginal } from "./queries";
import { completeOriginal, deletePhotoOriginal, findOriginalTarget, headPhotoOriginal, isPhotoIdInUse, putOriginalIfMissing, type OriginalTarget } from "./original/queries";
import { FORM_OVERHEAD_BYTES, PHOTO_MAX_BYTES, byteCount, sha256Hex } from "./upload";

// The second step of a photo that sent its small copies first. These routes ignore FEATURE_FLAG_SMALL_COPIES_FIRST,
// so a photo already waiting for its original still gets it after the flag goes off.

function complete(id: string): Response {
  return Response.json({ id, complete: true }, { headers: { "cache-control": "private, no-store" } });
}

async function uploaderTarget(request: Request, env: Env, event: OpenEvent, id: string): Promise<OriginalTarget | Response> {
  const gid = guestId(request, event.share_token);
  if (!gid) return notFound();
  return (await findOriginalTarget(env, event.id, id, gid)) ?? notFound();
}

// A five-minute link to PUT the original straight to R2.
export async function originalLink(request: Request, env: Env, event: OpenEvent, id: string, readForm: () => Promise<FormData>): Promise<Response> {
  const storage = directStorage(env);
  if (!storage) return notFound();
  const photo = await uploaderTarget(request, env, event, id);
  if (photo instanceof Response) return photo;
  if (!photo.isAwaitingOriginal) return complete(id);
  if (Number(request.headers.get("content-length")) > FORM_OVERHEAD_BYTES) return badRequest("Send only the photo’s size here.", 413);
  const form = await readForm().catch(() => null);
  const bytes = byteCount(form?.get("bytes"));
  if (bytes === 0 || bytes > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  const link = await writeLink(storage, photoKeys(event.id, id).original, photo.contentType, bytes);
  return Response.json(link, { headers: { "cache-control": "private, no-store" } });
}

// Called after the PUT to R2. Nothing the phone said is trusted: the size and hash are read from the stored file.
export async function originalArrived(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const gid = guestId(request, event.share_token);
  if (!gid) return notFound();
  const photo = await findOriginalTarget(env, event.id, id, gid);
  if (!photo) return dropStrayOriginal(env, event.id, id);
  if (!photo.isAwaitingOriginal) return complete(id);
  return checkOriginal(env, event.id, id);
}

// The Worker's way in, for when R2 can't be reached directly.
export async function uploadOriginal(request: Request, env: Env, event: OpenEvent, id: string, readForm: () => Promise<FormData>): Promise<Response> {
  if (Number(request.headers.get("content-length")) > PHOTO_MAX_BYTES + FORM_OVERHEAD_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  const photo = await uploaderTarget(request, env, event, id);
  if (photo instanceof Response) return photo;
  if (!photo.isAwaitingOriginal) return complete(id);
  const form = await readForm().catch(() => null);
  const original = form?.get("original");
  if (!(original instanceof File)) return badRequest("Missing photo.");
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  await putOriginalIfMissing(env, event.id, photo, original);
  return checkOriginal(env, event.id, id);
}

// An original that landed after its photo was deleted goes too. One still on its way to an unfinished upload stays.
async function dropStrayOriginal(env: Env, eventId: number, id: string): Promise<Response> {
  const isStray = !(await isPhotoIdInUse(env, eventId, id));
  if (isStray) await deletePhotoOriginal(env, eventId, id);
  return notFound();
}

async function checkOriginal(env: Env, eventId: number, id: string): Promise<Response> {
  const stored = await headPhotoOriginal(env, eventId, id);
  if (!stored || stored.size === 0) return badRequest("The full size didn’t arrive.", 409);
  if (stored.size > PHOTO_MAX_BYTES) {
    await deletePhotoOriginal(env, eventId, id);
    return badRequest("Photos must be under 25 MB.", 413);
  }
  const body = await readOriginal(env, eventId, id);
  if (!body) return badRequest("The full size didn’t arrive.", 409);
  const hash = await sha256Hex(body);
  if (await completeOriginal(env, eventId, id, stored.size, hash)) return complete(id);
  // Another uploader's copy completed it first, or the photo was deleted meanwhile.
  if (await isPhotoIdInUse(env, eventId, id)) return complete(id);
  await deletePhotoOriginal(env, eventId, id);
  return notFound();
}
