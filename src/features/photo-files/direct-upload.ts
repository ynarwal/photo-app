import { guestIdSetCookie } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { badRequest, notFound } from "../../core/html";
import { savesLocations } from "../photo-map";
import { directStorage, writeLink } from "./presign";
import {
  addPendingUpload,
  findPendingUpload,
  photoKeys,
  readOriginal,
  readThumb,
  recordPendingUpload,
  uploadChecks,
  uploadedSizes,
  uploadedSmallSizes,
  type Coordinates,
  type UploadedSizes,
} from "./queries";
import {
  DISPLAY_MAX_BYTES,
  byteCount,
  declaredOriginal,
  sendsSmallCopiesFirst,
  FORM_OVERHEAD_BYTES,
  IMAGE_TYPES,
  PHOTO_MAX_BYTES,
  THUMB_MAX_BYTES,
  UPLOAD_LIMIT_WINDOW_MS,
  parseCoordinates,
  parseSender,
  pixelCount,
  recordPhoto,
  refuseOtherEventsAlbum,
  refuseOverLimit,
  sha256Hex,
  takenAtMillis,
} from "./upload";

// The links last five minutes to start sending, and a big photo on poor wifi can take much longer to arrive.
const FINISH_WITHIN_MS = 60 * 60 * 1000;

type PhotoDetails = {
  contentType: string;
  sizes: UploadedSizes;
  declaredHash: string | null;
  albumId: number | null;
  width: number | null;
  height: number | null;
  takenAt: number | null;
  coordinates: Coordinates | null;
};

// What the browser says about the photo it wants to send, or the response that turns it down.
function parseDetails(form: FormData): PhotoDetails | Response {
  const contentType = String(form.get("type") ?? "");
  if (!IMAGE_TYPES.has(contentType)) return badRequest("Only images are allowed.", 415);
  const sizes = { original: byteCount(form.get("original_bytes")), thumb: byteCount(form.get("thumb_bytes")), display: byteCount(form.get("display_bytes")) };
  const wrongSize = refuseWrongSize(sizes);
  if (wrongSize) return wrongSize;
  return {
    contentType,
    sizes,
    declaredHash: declaredOriginal(form)?.hash ?? null,
    albumId: Number(form.get("album")) || null,
    width: pixelCount(form.get("width")),
    height: pixelCount(form.get("height")),
    takenAt: takenAtMillis(form.get("taken_at"), Date.now()),
    coordinates: parseCoordinates(form.get("latitude"), form.get("longitude")),
  };
}

// Hands out links for the browser to send one photo's files straight to R2: the small copies alone when its original follows later.
export async function startDirectUpload(request: Request, env: Env, event: OpenEvent, readForm: () => Promise<FormData>): Promise<Response> {
  const storage = directStorage(env);
  if (!storage) return notFound();
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > FORM_OVERHEAD_BYTES) return badRequest("Send only the photo’s details here.", 413);
  const details = parseDetails(await readForm());
  if (details instanceof Response) return details;

  const limitGuestId = sender.isHost ? null : sender.existingGuestId;
  const checks = await uploadChecks(env, event.id, limitGuestId, Date.now() - UPLOAD_LIMIT_WINDOW_MS, details.albumId, null);
  const refusal = refuseOverLimit(checks) ?? refuseOtherEventsAlbum(checks, event);
  if (refusal) return refusal;

  const id = crypto.randomUUID();
  const gid = sender.existingGuestId ?? crypto.randomUUID();
  const { contentType, sizes, albumId, width, height, takenAt } = details;
  const coordinates = savesLocations(env, event) ? details.coordinates : null;
  const declaredHash = sendsSmallCopiesFirst(env) ? details.declaredHash : null;
  await addPendingUpload(env, {
    id,
    event_id: event.id,
    guest_id: gid,
    content_type: contentType,
    album_id: albumId,
    width,
    height,
    taken_at: takenAt,
    latitude: coordinates?.latitude ?? null,
    longitude: coordinates?.longitude ?? null,
    declared_hash: declaredHash,
    declared_original_bytes: declaredHash === null ? null : sizes.original,
  });
  const keys = photoKeys(event.id, id);
  const [thumb, display] = await Promise.all([writeLink(storage, keys.thumb, "image/jpeg", sizes.thumb), writeLink(storage, keys.display, "image/jpeg", sizes.display)]);
  const links = declaredHash === null ? { original: await writeLink(storage, keys.original, contentType, sizes.original), thumb, display } : { thumb, display };
  const started = Response.json({ id, ...links }, { status: 201, headers: { "cache-control": "private, no-store" } });
  if (!sender.existingGuestId) started.headers.append("set-cookie", guestIdSetCookie(event.share_token, gid));
  return started;
}

// Records the photo once its files are in R2. Nothing the browser said about the files is trusted: sizes and hash come from R2.
export async function finishDirectUpload(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, id: string): Promise<Response> {
  if (!directStorage(env)) return notFound();
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  if (!sender.existingGuestId) return notFound();
  const pending = await findPendingUpload(env, event.id, id, sender.existingGuestId, Date.now() - FINISH_WITHIN_MS);
  if (!pending) return notFound();

  const original =
    pending.declared_hash === null ? await measureWhole(env, event.id, id) : await measureSmallCopies(env, event.id, id, pending.declared_hash, pending.declared_original_bytes ?? 0);
  if (original instanceof Response) return original;

  const checks = await uploadChecks(env, event.id, null, 0, pending.album_id, original.contentHash);
  const upload = {
    id,
    contentType: pending.content_type,
    ...original,
    width: pending.width,
    height: pending.height,
    takenAt: pending.taken_at,
    coordinates: pending.latitude === null || pending.longitude === null ? null : { latitude: pending.latitude, longitude: pending.longitude },
    readThumb: () => readThumb(env, event.id, id),
  };
  return recordPhoto(env, ctx, event, sender, upload, checks, (photo) => recordPendingUpload(env, photo));
}

type MeasuredOriginal = { originalBytes: number; contentHash: string; awaitingOriginal: boolean };

// All three files are in R2, so the original's size and hash come from there.
async function measureWhole(env: Env, eventId: number, id: string): Promise<MeasuredOriginal | Response> {
  const sizes = await uploadedSizes(env, eventId, id);
  if (!sizes) return badRequest("The photo didn’t arrive.", 409);
  const wrongSize = refuseWrongSize(sizes);
  if (wrongSize) return wrongSize;
  const original = await readOriginal(env, eventId, id);
  if (!original) return badRequest("The photo didn’t arrive.", 409);
  return { originalBytes: sizes.original, contentHash: await sha256Hex(original), awaitingOriginal: false };
}

// Only the small copies are in R2. The original's declared size and hash stand until it arrives and is checked.
async function measureSmallCopies(env: Env, eventId: number, id: string, declaredHash: string, declaredBytes: number): Promise<MeasuredOriginal | Response> {
  const sizes = await uploadedSmallSizes(env, eventId, id);
  if (!sizes) return badRequest("The photo didn’t arrive.", 409);
  const wrongSize = refuseWrongSize({ original: declaredBytes, ...sizes });
  if (wrongSize) return wrongSize;
  return { originalBytes: declaredBytes, contentHash: declaredHash, awaitingOriginal: true };
}

function refuseWrongSize({ original, thumb, display }: UploadedSizes): Response | null {
  const fits = (bytes: number, max: number) => bytes > 0 && bytes <= max;
  if (!fits(original, PHOTO_MAX_BYTES)) return badRequest("Photos must be under 25 MB.", 413);
  if (!fits(thumb, THUMB_MAX_BYTES)) return badRequest("Thumbnail is too large.", 413);
  if (!fits(display, DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);
  return null;
}
