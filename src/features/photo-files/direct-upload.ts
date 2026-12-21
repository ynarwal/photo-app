import { guestIdSetCookie } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { badRequest, notFound } from "../../core/html";
import { savesLocations } from "../photo-map";
import { directStorage, writeLink } from "./presign";
import { isSmallCopiesFirstOn } from "./flag";
import {
  addPendingUpload,
  findPendingUpload,
  photoKeys,
  readOriginal,
  readThumb,
  recordPendingUpload,
  uploadChecks,
  uploadedSizes,
  uploadedSmallCopySizes,
  type Coordinates,
  type UploadedSizes,
} from "./queries";
import {
  FORM_OVERHEAD_BYTES,
  IMAGE_TYPES,
  UPLOAD_LIMIT_WINDOW_MS,
  byteCount,
  parseCoordinates,
  parseHash,
  parseSender,
  pixelCount,
  recordPhoto,
  refuseOtherEventsAlbum,
  refuseOverLimit,
  refuseWrongSize,
  sha256Hex,
  takenAtMillis,
  type Upload,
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
    declaredHash: parseHash(form.get("original_hash")),
    albumId: Number(form.get("album")) || null,
    width: pixelCount(form.get("width")),
    height: pixelCount(form.get("height")),
    takenAt: takenAtMillis(form.get("taken_at"), Date.now()),
    coordinates: parseCoordinates(form.get("latitude"), form.get("longitude")),
  };
}

// Hands out links for the browser to send one photo's files straight to R2. A photo sending its small copies first gets no link for its original.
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
  const declaredHash = isSmallCopiesFirstOn(env) ? details.declaredHash : null;
  const sendsOriginalLater = declaredHash !== null;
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
    declared_original_bytes: sendsOriginalLater ? sizes.original : null,
  });
  const keys = photoKeys(event.id, id);
  const [original, thumb, display] = await Promise.all([
    sendsOriginalLater ? null : writeLink(storage, keys.original, contentType, sizes.original),
    writeLink(storage, keys.thumb, "image/jpeg", sizes.thumb),
    writeLink(storage, keys.display, "image/jpeg", sizes.display),
  ]);
  const links = original ? { id, original, thumb, display } : { id, thumb, display };
  const started = Response.json(links, { status: 201, headers: { "cache-control": "private, no-store" } });
  if (!sender.existingGuestId) started.headers.append("set-cookie", guestIdSetCookie(event.share_token, gid));
  return started;
}

// Records the photo once its files are in R2. Sizes and hash come from R2, except an original sent later, which is checked when it arrives.
export async function finishDirectUpload(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, id: string): Promise<Response> {
  if (!directStorage(env)) return notFound();
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  if (!sender.existingGuestId) return notFound();
  const pending = await findPendingUpload(env, event.id, id, sender.existingGuestId, Date.now() - FINISH_WITHIN_MS);
  if (!pending) return notFound();

  const { declared_hash: declaredHash, declared_original_bytes: declaredBytes } = pending;
  const sendsOriginalLater = declaredHash !== null && declaredBytes !== null;
  const arrived = sendsOriginalLater ? await smallCopiesArrived(env, event.id, id, declaredHash, declaredBytes) : await wholePhotoArrived(env, event.id, id);
  if (arrived instanceof Response) return arrived;

  const checks = await uploadChecks(env, event.id, null, 0, pending.album_id, arrived.contentHash);
  const upload: Upload = {
    id,
    contentType: pending.content_type,
    ...arrived,
    width: pending.width,
    height: pending.height,
    takenAt: pending.taken_at,
    coordinates: pending.latitude === null || pending.longitude === null ? null : { latitude: pending.latitude, longitude: pending.longitude },
    readThumb: () => readThumb(env, event.id, id),
  };
  return recordPhoto(env, ctx, event, sender, upload, checks, (photo) => recordPendingUpload(env, photo));
}

type Arrived = Pick<Upload, "originalBytes" | "contentHash" | "awaitingOriginal">;

async function wholePhotoArrived(env: Env, eventId: number, id: string): Promise<Arrived | Response> {
  const sizes = await uploadedSizes(env, eventId, id);
  if (!sizes) return badRequest("The photo didn’t arrive.", 409);
  const wrongSize = refuseWrongSize(sizes);
  if (wrongSize) return wrongSize;
  const original = await readOriginal(env, eventId, id);
  if (!original) return badRequest("The photo didn’t arrive.", 409);
  return { originalBytes: sizes.original, contentHash: await sha256Hex(original), awaitingOriginal: false };
}

async function smallCopiesArrived(env: Env, eventId: number, id: string, declaredHash: string, declaredBytes: number): Promise<Arrived | Response> {
  const sizes = await uploadedSmallCopySizes(env, eventId, id);
  if (!sizes) return badRequest("The photo didn’t arrive.", 409);
  const wrongSize = refuseWrongSize({ original: declaredBytes, ...sizes });
  if (wrongSize) return wrongSize;
  return { originalBytes: declaredBytes, contentHash: declaredHash, awaitingOriginal: true };
}
