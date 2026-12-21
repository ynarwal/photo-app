import { guestId } from "../../../core/event";
import type { OpenEvent } from "../../../core/queries";
import { badRequest, notFound } from "../../../core/html";
import { directStorage, writeLink } from "../presign";
import { photoKeys } from "../queries";
import { FORM_OVERHEAD_BYTES, PHOTO_MAX_BYTES, byteCount, sha256Hex } from "../upload";
import { deleteOriginal, findOriginalStep, getOriginal, markOriginalArrived, storeOriginalIfMissing, type AwaitingOriginal, type OriginalStep } from "./queries";

const ORIGINAL_BODY_MAX_BYTES = PHOTO_MAX_BYTES + FORM_OVERHEAD_BYTES;

function findStep(request: Request, env: Env, event: OpenEvent, id: string): Promise<OriginalStep> {
  return findOriginalStep(env, event.id, id, guestId(request, event.share_token));
}

function complete(): Response {
  return Response.json({ complete: true }, { headers: { "cache-control": "private, no-store" } });
}

function fitsPhoto(bytes: number): boolean {
  return bytes > 0 && bytes <= PHOTO_MAX_BYTES;
}

// A write link for the original of a photo added from its small copies. Without direct storage the phone sends it through the Worker instead.
export async function originalLink(request: Request, env: Env, event: OpenEvent, id: string, readForm: () => Promise<FormData>): Promise<Response> {
  const storage = directStorage(env);
  if (!storage) return notFound();
  const step = await findStep(request, env, event, id);
  if (step.state !== "awaiting") return notFound();
  const form = await readForm().catch(() => null);
  const bytes = byteCount(form?.get("bytes"));
  if (!fitsPhoto(bytes)) return badRequest("Photos must be under 25 MB.", 413);
  const link = await writeLink(storage, photoKeys(event.id, id).original, step.photo.contentType, bytes);
  return Response.json(link, { headers: { "cache-control": "private, no-store" } });
}

// Called once the phone has sent the original to its link. A photo deleted meanwhile has its original removed.
export async function originalArrived(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const step = await findStep(request, env, event, id);
  if (step.state === "gone") {
    await deleteOriginal(env, event.id, id);
    return notFound();
  }
  if (step.state === "not-theirs") return notFound();
  if (step.state === "complete") return complete();
  return completeOriginal(env, step.photo);
}

// The original sent through the Worker, when R2 can't take it directly.
export async function uploadOriginal(request: Request, env: Env, event: OpenEvent, id: string, readForm: () => Promise<FormData>): Promise<Response> {
  const step = await findStep(request, env, event, id);
  if (step.state === "complete") return complete();
  if (step.state !== "awaiting") return notFound();
  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > ORIGINAL_BODY_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  const form = await readForm().catch(() => null);
  const original = form?.get("original");
  if (!(original instanceof File)) return badRequest("Missing photo.");
  if (original.type !== step.photo.contentType) return badRequest("This isn’t the photo’s original.", 415);
  if (!fitsPhoto(original.size)) return badRequest("Photos must be under 25 MB.", 413);
  await storeOriginalIfMissing(env, step.photo, original);
  return completeOriginal(env, step.photo);
}

// Nothing the phone declared is trusted from here: the size and hash come from the file in R2.
async function completeOriginal(env: Env, photo: AwaitingOriginal): Promise<Response> {
  const original = await getOriginal(env, photo.eventId, photo.id);
  if (!original) return badRequest("The photo didn’t arrive.", 409);
  if (!fitsPhoto(original.size)) {
    await original.body.cancel();
    await deleteOriginal(env, photo.eventId, photo.id);
    return badRequest("Photos must be under 25 MB.", 413);
  }
  const state = await markOriginalArrived(env, photo, original.size, await sha256Hex(original.body));
  if (state === "gone") {
    await deleteOriginal(env, photo.eventId, photo.id);
    return notFound();
  }
  return complete();
}
