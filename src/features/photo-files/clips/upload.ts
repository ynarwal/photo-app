import { guestIdSetCookie } from "../../../core/guest-id";
import type { OpenEvent } from "../../../core/queries";
import { badRequest, notFound } from "../../../core/html";
import { hasStarted, noTryOutRoomForClipMessage, TRY_OUT_PHOTOS } from "../../../core/event-start";
import { CLIP_ROOM, downloadName } from "../../../core/photos";
import { savesLocations } from "../../photo-map";
import { noRoomForClipMessage } from "../../plans";
import { freeRoom, readCopies, recordPendingUpload, uploadChecks } from "../queries";
import {
  DISPLAY_MAX_BYTES,
  FORM_OVERHEAD_BYTES,
  THUMB_MAX_BYTES,
  UPLOAD_LIMIT_WINDOW_MS,
  countSender,
  filesLookLikeImages,
  parseCoordinates,
  parseSender,
  pixelCount,
  recordPhoto,
  refuseOtherEventsAlbum,
  refuseOverLimit,
  roomFor,
  takenAtMillis,
  type Sender,
} from "../upload";
import { addPendingClip, findPendingClip, findRecordedClip, joinParts, storePart, type ClipFile, type ClipSizes, type Still } from "./queries";

export const CLIP_MAX_SECONDS = 30;
export const CLIP_MAX_BYTES = 100 * 1024 * 1024;
// R2 needs every part but the last to be the same size, and at least 5 MB.
export const PART_BYTES = 8 * 1024 * 1024;
export const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/webm", "video/3gpp"]);

// Phones stop recording a few frames late, so a 30 second clip is often a little longer.
const DURATION_MAX_MS = CLIP_MAX_SECONDS * 1000 + 500;
const COPY_MAX_BYTES = 20 * 1024 * 1024;
const FINISH_WITHIN_MS = 60 * 60 * 1000;
const START_BODY_MAX_BYTES = THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;

type ClipDetails = { contentType: string; sizes: ClipSizes; durationMs: number; still: Still };

function wholeNumber(value: unknown): number {
  return typeof value === "string" && /^\d{1,9}$/.test(value) ? Number(value) : 0;
}

function parseStill(form: FormData): Still | Response {
  const thumb = form.get("thumb");
  const display = form.get("display");
  if (!(thumb instanceof File) || !(display instanceof File)) return badRequest("Missing the video’s picture.");
  if (thumb.type !== "image/jpeg" || display.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);
  if (display.size === 0 || display.size > DISPLAY_MAX_BYTES) return badRequest("Screen-sized copy is too large.", 413);
  return { thumb, display };
}

function parseDetails(form: FormData): ClipDetails | Response {
  const contentType = String(form.get("type") ?? "");
  if (!VIDEO_TYPES.has(contentType)) return badRequest("This kind of video isn’t supported.", 415);
  const durationMs = wholeNumber(form.get("duration_ms"));
  if (durationMs === 0) return badRequest("Missing the video’s length.");
  if (durationMs > DURATION_MAX_MS) return badRequest(`Videos can be up to ${CLIP_MAX_SECONDS} seconds.`, 413);
  const sizes = { original: wholeNumber(form.get("original_bytes")), clip: wholeNumber(form.get("clip_bytes")) };
  if (sizes.original === 0 || sizes.original > CLIP_MAX_BYTES) return badRequest("Videos must be under 100 MB.", 413);
  if (sizes.clip > COPY_MAX_BYTES) return badRequest("The compressed video is too large.", 413);
  const still = parseStill(form);
  return still instanceof Response ? still : { contentType, sizes, durationMs, still };
}

export async function startClip(request: Request, env: Env, event: OpenEvent, readForm: () => Promise<FormData>): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > START_BODY_MAX_BYTES) return badRequest("Send only the video’s details and picture here.", 413);
  const form = await readForm();
  const details = parseDetails(form);
  if (details instanceof Response) return details;
  if (!(await filesLookLikeImages([details.still.thumb, details.still.display]))) return badRequest("Only images are allowed.", 415);

  const limitGuestId = sender.isHost ? null : sender.existingGuestId;
  const albumId = wholeNumber(form.get("album")) || null;
  const checks = await uploadChecks(env, event.id, limitGuestId, Date.now() - UPLOAD_LIMIT_WINDOW_MS, albumId, null);
  const refusal = refuseOverLimit(checks, CLIP_ROOM) ?? refuseOtherEventsAlbum(checks, event) ?? refuseNoRoom(event, sender, checks.recent.eventPhotos);
  if (refusal) return refusal;

  const id = crypto.randomUUID();
  const gid = sender.existingGuestId ?? crypto.randomUUID();
  const coordinates = savesLocations(env, event) ? parseCoordinates(form.get("latitude"), form.get("longitude")) : null;
  const clip = {
    id,
    event_id: event.id,
    guest_id: gid,
    content_type: details.contentType,
    album_id: albumId,
    width: pixelCount(form.get("width")),
    height: pixelCount(form.get("height")),
    taken_at: takenAtMillis(form.get("taken_at"), Date.now()),
    latitude: coordinates?.latitude ?? null,
    longitude: coordinates?.longitude ?? null,
    duration_ms: details.durationMs,
    sizes: details.sizes,
  };
  const hasRoom = await addPendingClip(env, clip, details.still, roomFor(event));
  if (!hasRoom) return refuseNoRoom(event, sender, Infinity) ?? badRequest("This event is full.", 403);
  const started = Response.json({ id, partBytes: PART_BYTES }, { status: 201, headers: { "cache-control": "private, no-store" } });
  if (!sender.existingGuestId) started.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return started;
}

function noRoomMessage(event: OpenEvent, { isHost }: Sender, photoCount: number): string | null {
  if (hasStarted(event)) return noRoomForClipMessage(event.plan, photoCount);
  return photoCount + CLIP_ROOM <= TRY_OUT_PHOTOS ? null : noTryOutRoomForClipMessage(event, isHost);
}

function refuseNoRoom(event: OpenEvent, sender: Sender, photoCount: number): Response | null {
  const message = noRoomMessage(event, sender, photoCount);
  return message === null ? null : badRequest(message, 403);
}

function partCount(bytes: number): number {
  return Math.ceil(bytes / PART_BYTES);
}

export async function receivePart(request: Request, env: Env, event: OpenEvent, id: string, file: ClipFile, partNumber: number): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  if (!sender.existingGuestId) return notFound();
  const clip = await findPendingClip(env, event.id, id, sender.existingGuestId, Date.now() - FINISH_WITHIN_MS);
  if (!clip) return notFound();
  const fileBytes = clip.sizes[file];
  const isPart = partNumber >= 1 && partNumber <= partCount(fileBytes);
  if (!isPart) return notFound();
  const expectedBytes = Math.min(PART_BYTES, fileBytes - (partNumber - 1) * PART_BYTES);
  if (!request.body || Number(request.headers.get("content-length")) !== expectedBytes) return badRequest("This part of the video is the wrong size.");
  const etag = await storePart(env, clip, file, partNumber, request.body, expectedBytes);
  return Response.json({ etag });
}

type Etags = { original: string[]; clip: string[] };

function parseEtags(body: unknown, sizes: ClipSizes): Etags | null {
  const { original, clip }: Record<string, unknown> = Object(body);
  const isList = (value: unknown, bytes: number): value is string[] => Array.isArray(value) && value.length === partCount(bytes) && value.every((etag) => typeof etag === "string");
  return isList(original, sizes.original) && isList(clip, sizes.clip) ? { original, clip } : null;
}

export async function finishClip(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, id: string, readBody: () => Promise<unknown>): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  if (!sender.existingGuestId) return notFound();
  const clip = await findPendingClip(env, event.id, id, sender.existingGuestId, Date.now() - FINISH_WITHIN_MS);
  if (!clip) return alreadyFinished(env, event, id, sender.existingGuestId);
  const etags = parseEtags(await readBody().catch(() => null), clip.sizes);
  if (!etags) return badRequest("Some of the video didn’t arrive.");

  const [original] = await Promise.all([joinParts(env, clip, "original", etags.original), clip.sizes.clip > 0 ? joinParts(env, clip, "clip", etags.clip) : null]);
  // The etag is made from the parts' checksums, so the same file always gets the same one, and the Worker never reads 100 MB to hash it.
  const contentHash = `clip-${original.etag}`;
  const [checks, guest] = await Promise.all([uploadChecks(env, event.id, null, 0, clip.album_id, contentHash), countSender(env, event, sender)]);
  const upload = {
    id,
    contentType: clip.content_type,
    originalBytes: original.size,
    contentHash,
    width: clip.width,
    height: clip.height,
    takenAt: clip.taken_at,
    coordinates: clip.latitude === null || clip.longitude === null ? null : { latitude: clip.latitude, longitude: clip.longitude },
    durationMs: clip.duration_ms,
    readCopies: () => readCopies(env, event.id, id, ["thumb"]),
  };
  if (checks.copy) await freeRoom(env, event.id, sender.existingGuestId, [id]);
  return recordPhoto(env, ctx, event, sender, guest, upload, checks, (photo) => recordPendingUpload(env, photo, roomFor(event)));
}

// The phone asks again when the answer to its first finish got lost.
async function alreadyFinished(env: Env, event: OpenEvent, id: string, guestId: string): Promise<Response> {
  const clip = await findRecordedClip(env, event.id, id, guestId);
  if (!clip) return notFound();
  const album = clip.album_id === null ? {} : { album: String(clip.album_id) };
  return Response.json({ id, pending: clip.approved === 0, saveName: downloadName(event.name, id, clip.content_type), ...album }, { status: 201 });
}
