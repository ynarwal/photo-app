import { guestId } from "../../core/event";
import { hasStarted, triedOutMessage, TRY_OUT_PHOTOS } from "../../core/event-start";
import { guestIdSetCookie, signedGuestId } from "../../core/guest-id";
import type { OpenEvent } from "../../core/queries";
import { eventHost, actingName } from "../../core/host-session";
import { badRequest } from "../../core/html";
import { downloadName, roomNeeded } from "../../core/photos";
import type { Emit } from "../../core/feature";
import { checkPhoto, emailHostAboutFlag } from "../ai-check";
import { savesLocations } from "../photo-map";
import { countUploader, emailHostAtLimits, emailHostNearPhotoLimit, fullEventMessage, isNearPhotoLimit, PHOTO_LIMITS } from "../plans";
import { looksLikeImage, OPENING_BYTES } from "./image-bytes";
import { addUploader, findCopy, freeRoom, releaseHeld, storeNewPhoto, uploadChecks, type Coordinates, type NewPhoto, type PhotoCopy, type Room, type UploadChecks } from "./queries";

export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const PIXEL_MAX = 100_000;
const TAKEN_AT_MIN = Date.UTC(2000, 0, 1);
const TAKEN_AT_FUTURE_MS = 24 * 60 * 60 * 1000;
const DEGREES_PATTERN = /^-?\d{1,3}(\.\d{1,10})?$/;
export const UPLOAD_LIMIT = 500;
const GIVEN_UP_MAX = 100;
export const UPLOAD_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;
export const DISPLAY_MAX_BYTES = 5 * 1024 * 1024;
export const FORM_OVERHEAD_BYTES = 64 * 1024;
const UPLOAD_BODY_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;
export const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);

function logFlagEmailFailure(error: unknown): void {
  console.error(`flagged photo email failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

function logLimitEmailFailure(error: unknown): void {
  console.error(`limit emails failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

export const NO_GUEST_ID_MESSAGE = "Reload the page to send your photos.";

export type Sender = { isHost: boolean; name: string; existingGuestId: string | null };

// The person adding a photo, or the response that turns them away.
export async function parseSender(request: Request, env: Env, event: OpenEvent): Promise<Sender | Response> {
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  // The host never counts as a guest, so their id needn't be signed.
  const existingGuestId = isHost ? guestId(request, event.share_token) : await signedGuestId(request, env, event);
  // The event page gives every guest a signed id, so a sender without one never opened it, or made their id up.
  if (!isHost && !existingGuestId) return badRequest(NO_GUEST_ID_MESSAGE, 403);
  return { isHost, name, existingGuestId };
}

// The phone names its uploads straight to storage that failed, so a photo sent again doesn't hold two places.
export async function freeGivenUpRoom(env: Env, event: OpenEvent, sender: Sender, form: FormData): Promise<void> {
  const ids = String(form.get("gave_up") ?? "").split(",", GIVEN_UP_MAX).filter((id) => id !== "");
  if (sender.existingGuestId && ids.length > 0) await freeRoom(env, event.id, sender.existingGuestId, ids);
}

export function refuseOverLimit(checks: UploadChecks, needed = 1): Response | null {
  if (checks.recent.n + needed <= UPLOAD_LIMIT) return null;
  if (needed > 1) return badRequest("You’ve added a lot in the last hour, so there’s no room for another video yet. Please wait a little and try again.", 429);
  return badRequest(`You’ve added ${UPLOAD_LIMIT} photos in the last hour. Please wait a little and try again.`, 429);
}

function noRoomMessage(event: OpenEvent, { isHost }: Sender, photoCount: number): string | null {
  if (hasStarted(event)) return fullEventMessage(event.plan, photoCount);
  return photoCount < TRY_OUT_PHOTOS ? null : triedOutMessage(event, isHost);
}

// A photo the event already has takes no more room, so it still goes in.
export function refuseFullEvent(checks: UploadChecks, event: OpenEvent, sender: Sender): Response | null {
  if (checks.copy) return null;
  const message = noRoomMessage(event, sender, checks.recent.eventPhotos);
  return message === null ? null : badRequest(message, 403);
}

// For a photo that passed the check above, but found the last room taken when it was saved.
export function refuseLateArrival(event: OpenEvent, sender: Sender): Response {
  return badRequest(noRoomMessage(event, sender, Infinity) ?? "This event is full.", 403);
}

// The inserts hold to this limit, so photos sent together can't slip past the few that try an event out and start it early.
export function roomFor(event: OpenEvent): Room {
  const limit = hasStarted(event) ? PHOTO_LIMITS[event.plan] : TRY_OUT_PHOTOS;
  return { limit, since: Date.now() - UPLOAD_LIMIT_WINDOW_MS };
}

export function refuseOtherEventsAlbum(checks: UploadChecks, event: OpenEvent): Response | null {
  const isOtherEventsAlbum = checks.album !== undefined && checks.album.event_id !== event.id;
  return isOtherEventsAlbum ? badRequest("Unknown album.") : null;
}

export async function uploadPhoto(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;

  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > UPLOAD_BODY_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);

  const form = await request.formData();
  await freeGivenUpRoom(env, event, sender, form);
  const original = form.get("original");
  const thumb = form.get("thumb");
  const displayField = form.get("display");
  const display = displayField instanceof File ? displayField : null;
  const albumField = String(form.get("album") ?? "");
  const width = pixelCount(form.get("width"));
  const height = pixelCount(form.get("height"));
  const takenAt = takenAtMillis(form.get("taken_at"), Date.now());
  const coordinates = parseCoordinates(form.get("latitude"), form.get("longitude"));

  const hashable = original instanceof File && original.size > 0 && original.size <= PHOTO_MAX_BYTES;
  const contentHash = hashable ? await sha256Hex(original.stream()) : null;
  const limitGuestId = sender.isHost ? null : sender.existingGuestId;
  const checks = await uploadChecks(env, event.id, limitGuestId, Date.now() - UPLOAD_LIMIT_WINDOW_MS, albumField ? Number(albumField) : null, contentHash);

  const overLimit = refuseOverLimit(checks);
  if (overLimit) return overLimit;
  if (!(original instanceof File) || !(thumb instanceof File)) return badRequest("Missing photo.");
  if (!IMAGE_TYPES.has(original.type) || thumb.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (display && display.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);
  if (display && (display.size === 0 || display.size > DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);
  if (!(await filesLookLikeImages([original, thumb, display]))) return badRequest("Only images are allowed.", 415);

  const refusal = refuseOtherEventsAlbum(checks, event) ?? refuseFullEvent(checks, event, sender);
  if (refusal) return refusal;

  const upload: Upload = { id: crypto.randomUUID(), contentType: original.type, originalBytes: original.size, contentHash, width, height, takenAt, coordinates, durationMs: null, readCopies: async () => [thumb, display ?? original] };
  const guest = countSender(env, event, sender);
  return recordPhoto(env, ctx, event, sender, guest, upload, checks, (photo) => storeNewPhoto(env, photo, { original, thumb, display }, roomFor(event)));
}

// Whether each file opens like the image type it was sent as. A missing file passes.
export async function filesLookLikeImages(files: (Blob | null)[]): Promise<boolean> {
  const checks = files.map(async (file) => file === null || looksLikeImage(new Uint8Array(await file.slice(0, OPENING_BYTES).arrayBuffer()), file.type));
  return (await Promise.all(checks)).every(Boolean);
}

export type Upload = Pick<NewPhoto, "id" | "contentType" | "originalBytes" | "contentHash" | "width" | "height" | "takenAt" | "coordinates" | "durationMs"> & {
  // What the AI check looks at: the thumbnail and what opens full size, or a clip's still.
  readCopies: () => Promise<Blob[]>;
};

type CountedGuest = { id: string; counted: Promise<Awaited<ReturnType<typeof countUploader>> | null> };

// The sender's guest id, new when they have none yet, and where it stands against the plan's guest limit, which a host doesn't count towards.
// The files can be stored meanwhile, so only the photo's row waits for the answer.
export function countSender(env: Env, event: OpenEvent, { isHost, existingGuestId }: Sender): CountedGuest {
  const id = existingGuestId ?? crypto.randomUUID();
  const counted = isHost ? Promise.resolve(null) : countUploader(env, event.id, id);
  counted.catch(() => {});
  return { id, counted };
}

// Every photo goes through here, however its files reached R2: plan limits, the host's approval, the AI check and duplicates.
export async function recordPhoto(
  env: Env,
  ctx: Pick<ExecutionContext, "waitUntil">,
  event: OpenEvent,
  sender: Sender,
  guest: CountedGuest,
  upload: Upload,
  checks: UploadChecks,
  store: (photo: NewPhoto) => Promise<PhotoCopy | "full" | null>,
): Promise<Response> {
  const { isHost, name, existingGuestId } = sender;
  const { readCopies, ...details } = upload;
  // The host may have removed the album since the guest opened the page. The photo still counts, without an album.
  const albumId = checks.album?.id ?? null;

  const pending = event.approval_required === 1 && !isHost;
  const { id: gid } = guest;
  // Only a guest's first photo can trip the limit, so the email goes out even when storing that photo fails.
  ctx.waitUntil(guest.counted.then((counted) => (counted?.canTripLimitEmail ? emailHostAtLimits(env, event.id) : undefined)).catch(logLimitEmailFailure));
  const needsAiCheck = event.flag_photos === 1 && !isHost && !pending && !checks.copy;
  const aiCheck = needsAiCheck ? readCopies().then((copies) => checkPhoto(env, event.id, copies)) : Promise.resolve(null);
  const stored =
    checks.copy ??
    (await store({
      ...details,
      coordinates: savesLocations(env, event) ? details.coordinates : null,
      eventId: event.id,
      guestName: name,
      guestId: gid,
      albumId,
      pending,
      held: guest.counted.then((counted) => counted?.visibility === "held"),
      flag: aiCheck,
    }));
  const counted = await guest.counted;
  const visibility = counted?.visibility ?? "shown";
  if (stored === "full") return refuseLateArrival(event, sender);
  if (!stored && isNearPhotoLimit(event.plan, checks.recent.eventPhotos + roomNeeded(upload.durationMs))) ctx.waitUntil(emailHostNearPhotoLimit(env, event.id, event.plan).catch(logLimitEmailFailure));
  const filedIn = stored ? await addUploader(env, stored.id, event.id, gid, albumId) : albumId;
  const flag = stored ? null : await aiCheck;
  if (flag) ctx.waitUntil(emailHostAboutFlag(env, event.id, flag).catch(logFlagEmailFailure));
  const id = stored?.id ?? upload.id;
  // A held photo is checked again, because the host may have paid while its files were being stored.
  const isShown = visibility === "shown" || (await countUploader(env, event.id, gid)).visibility === "shown";
  const mayBeHeld = stored !== null || visibility === "held";
  if (isShown && mayBeHeld) await releaseHeld(env, id, event.id);
  const isPending = stored ? stored.approved === 0 : pending || flag !== null;
  const contentType = stored?.content_type ?? upload.contentType;
  const created = Response.json({ id, pending: isPending, saveName: downloadName(event.name, id, contentType), ...inAlbum(filedIn) }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return created;
}

function inAlbum(albumId: number | null): { album?: string } {
  return albumId === null ? {} : { album: String(albumId) };
}

// Lets the page skip sending a file the event already has: the guest becomes an uploader of the stored copy.
export async function claimKnownPhoto(request: Request, env: Env, event: OpenEvent, emit: Emit): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const { isHost, existingGuestId } = sender;

  const data: unknown = await request.json().catch(() => null);
  const hash = data && typeof data === "object" && "hash" in data ? data.hash : null;
  if (typeof hash !== "string" || !SHA256_HEX_PATTERN.test(hash)) return badRequest("Missing photo hash.");
  const album = data && typeof data === "object" && "album" in data ? data.album : null;
  const albumId = typeof album === "string" && /^\d{1,15}$/.test(album) ? Number(album) : null;

  const copy = await findCopy(env, event.id, hash);
  if (!copy) return Response.json({ known: false });

  const gid = existingGuestId ?? crypto.randomUUID();
  const filedIn = await addUploader(env, copy.id, event.id, gid, albumId);
  const isShown = isHost || (await countUploader(env, event.id, gid)).visibility === "shown";
  if (isShown) await releaseHeld(env, copy.id, event.id);
  if (!isHost) emit("guestContributed", { eventId: event.id });
  const found = Response.json({ known: true, id: copy.id, pending: copy.approved === 0, saveName: downloadName(event.name, copy.id, copy.content_type), ...inAlbum(filedIn) });
  if (!existingGuestId) found.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return found;
}

// A whole number from 1 to PIXEL_MAX, or null.
export function pixelCount(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return null;
  const count = Number(value);
  return count >= 1 && count <= PIXEL_MAX ? count : null;
}

// Epoch milliseconds from the year 2000 to a day from now, or null.
export function takenAtMillis(value: unknown, now: number): number | null {
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value)) return null;
  const millis = Number(value);
  const isInRange = millis >= TAKEN_AT_MIN && millis <= now + TAKEN_AT_FUTURE_MS;
  return isInRange ? millis : null;
}

function degreesWithin(value: unknown, max: number): number | null {
  if (typeof value !== "string" || !DEGREES_PATTERN.test(value)) return null;
  const degrees = Number(value);
  return Math.abs(degrees) <= max ? degrees : null;
}

// Where a photo was taken, or null without two usable numbers. Cameras with no fix write 0, 0.
export function parseCoordinates(latitudeField: unknown, longitudeField: unknown): Coordinates | null {
  const latitude = degreesWithin(latitudeField, 90);
  const longitude = degreesWithin(longitudeField, 180);
  if (latitude === null || longitude === null) return null;
  const isUnset = latitude === 0 && longitude === 0;
  return isUnset ? null : { latitude, longitude };
}

export async function sha256Hex(data: ReadableStream<Uint8Array>): Promise<string> {
  const stream = new crypto.DigestStream("SHA-256");
  await data.pipeTo(stream);
  const digest = await stream.digest;
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
