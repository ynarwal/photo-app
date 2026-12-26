import { guestIdSetCookie } from "../../core/guest-id";
import type { OpenEvent } from "../../core/queries";
import { badRequest, notFound } from "../../core/html";
import { savesLocations } from "../photo-map";
import { directStorage, writeLink } from "./presign";
import { freeRoom, photoKeys, readCopies, recordPendingUpload, uploadChecks, type Coordinates } from "./queries";
import { dropPendingUpload, findPendingUpload, holdRoom, uploadedFiles, type UploadedSizes } from "./pending/queries";
import { looksLikeImage } from "./image-bytes";
import {
  DISPLAY_MAX_BYTES,
  FORM_OVERHEAD_BYTES,
  IMAGE_TYPES,
  PHOTO_MAX_BYTES,
  THUMB_MAX_BYTES,
  UPLOAD_LIMIT,
  countSender,
  freeGivenUpRoom,
  parseCoordinates,
  parseSender,
  pixelCount,
  recordPhoto,
  refuseFullEvent,
  refuseLateArrival,
  refuseOtherEventsAlbum,
  refuseOverLimit,
  roomFor,
  sha256Hex,
  takenAtMillis,
} from "./upload";

// The links last five minutes to start sending, and a big photo on poor wifi can take much longer to arrive.
// Plain words, so the page can tell this from a link that stopped working, which answers with the not-found page.
const DIRECT_OFF_MESSAGE = "Photos go through the server for now.";
const FINISH_WITHIN_MS = 60 * 60 * 1000;

type PhotoDetails = { contentType: string; sizes: UploadedSizes; albumId: number | null; width: number | null; height: number | null; takenAt: number | null; coordinates: Coordinates | null };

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
    albumId: Number(form.get("album")) || null,
    width: pixelCount(form.get("width")),
    height: pixelCount(form.get("height")),
    takenAt: takenAtMillis(form.get("taken_at"), Date.now()),
    coordinates: parseCoordinates(form.get("latitude"), form.get("longitude")),
  };
}

// Hands out links for the browser to send one photo's three files straight to R2.
export async function startDirectUpload(request: Request, env: Env, event: OpenEvent, readForm: () => Promise<FormData>): Promise<Response> {
  const storage = directStorage(env);
  if (!storage) return badRequest(DIRECT_OFF_MESSAGE, 404);
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > FORM_OVERHEAD_BYTES) return badRequest("Send only the photo’s details here.", 413);
  const form = await readForm();
  const details = parseDetails(form);
  if (details instanceof Response) return details;
  await freeGivenUpRoom(env, event, sender, form);

  const id = crypto.randomUUID();
  const gid = sender.existingGuestId ?? crypto.randomUUID();
  const { contentType, sizes, albumId, width, height, takenAt } = details;
  const coordinates = savesLocations(env, event) ? details.coordinates : null;
  const upload = { id, event_id: event.id, guest_id: gid, content_type: contentType, album_id: albumId, width, height, taken_at: takenAt, latitude: coordinates?.latitude ?? null, longitude: coordinates?.longitude ?? null };
  const { checks, isHeld } = await holdRoom(env, upload, { room: roomFor(event), guestId: sender.isHost ? null : sender.existingGuestId, perHour: UPLOAD_LIMIT });
  const refusal = refuseOverLimit(checks) ?? refuseOtherEventsAlbum(checks, event) ?? refuseFullEvent(checks, event, sender);
  if (refusal) return refusal;
  if (!isHeld) return refuseLateArrival(event, sender);
  const keys = photoKeys(event.id, id);
  const [original, thumb, display] = await Promise.all([
    writeLink(storage, keys.original, contentType, sizes.original),
    writeLink(storage, keys.thumb, "image/jpeg", sizes.thumb),
    writeLink(storage, keys.display, "image/jpeg", sizes.display),
  ]);
  const started = Response.json({ id, original, thumb, display }, { status: 201, headers: { "cache-control": "private, no-store" } });
  if (!sender.existingGuestId) started.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return started;
}

// Records the photo once its files are in R2. Nothing the browser said about the files is trusted: sizes and hash come from R2.
export async function finishDirectUpload(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, id: string): Promise<Response> {
  if (!directStorage(env)) return notFound();
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  if (!sender.existingGuestId) return notFound();
  const [pending, files] = await Promise.all([findPendingUpload(env, event.id, id, sender.existingGuestId, Date.now() - FINISH_WITHIN_MS), uploadedFiles(env, event.id, id)]);
  if (!pending) {
    await files?.original.cancel();
    return notFound();
  }
  if (!files) return badRequest("The photo didn’t arrive.", 409);
  const { sizes, openings } = files;
  const wrongSize = refuseWrongSize(sizes);
  if (wrongSize) {
    await files.original.cancel();
    return wrongSize;
  }
  const isImage = looksLikeImage(openings.original, pending.content_type) && looksLikeImage(openings.thumb, "image/jpeg") && looksLikeImage(openings.display, "image/jpeg");
  if (!isImage) {
    await files.original.cancel();
    await dropPendingUpload(env, event.id, id);
    return badRequest("Only images are allowed.", 415);
  }
  const contentHash = await sha256Hex(files.original);

  const guest = countSender(env, event, sender);
  const checks = await uploadChecks(env, event.id, null, 0, pending.album_id, contentHash);
  const upload = {
    id,
    contentType: pending.content_type,
    originalBytes: sizes.original,
    contentHash,
    width: pending.width,
    height: pending.height,
    takenAt: pending.taken_at,
    coordinates: pending.latitude === null || pending.longitude === null ? null : { latitude: pending.latitude, longitude: pending.longitude },
    durationMs: null,
    readCopies: () => readCopies(env, event.id, id, ["thumb", "display"]),
  };
  if (checks.copy) await freeRoom(env, event.id, sender.existingGuestId, [id]);
  return recordPhoto(env, ctx, event, sender, guest, upload, checks, (photo) => recordPendingUpload(env, photo, roomFor(event)));
}

function refuseWrongSize({ original, thumb, display }: UploadedSizes): Response | null {
  const fits = (bytes: number, max: number) => bytes > 0 && bytes <= max;
  if (!fits(original, PHOTO_MAX_BYTES)) return badRequest("Photos must be under 25 MB.", 413);
  if (!fits(thumb, THUMB_MAX_BYTES)) return badRequest("Thumbnail is too large.", 413);
  if (!fits(display, DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);
  return null;
}

// Zero, which no file may be, when the value isn't a whole number.
function byteCount(value: unknown): number {
  return typeof value === "string" && /^\d{1,9}$/.test(value) ? Number(value) : 0;
}
