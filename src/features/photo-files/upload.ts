import { guestId, guestIdSetCookie } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { eventHost, actingName } from "../../core/host-session";
import { badRequest } from "../../core/html";
import { downloadName } from "../../core/photos";
import type { Emit } from "../../core/feature";
import { checkPhoto, emailHostAboutFlag } from "../ai-check";
import { savesLocations } from "../photo-map";
import { countUploader, emailHostAtLimits } from "../plans";
import { isSmallCopiesFirstOn } from "./flag";
import { addUploader, findCopy, releaseHeld, storeNewPhoto, uploadChecks, type Coordinates, type NewPhoto, type PhotoCopy, type UploadChecks, type UploadedSizes } from "./queries";

export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const PIXEL_MAX = 100_000;
const TAKEN_AT_MIN = Date.UTC(2000, 0, 1);
const TAKEN_AT_FUTURE_MS = 24 * 60 * 60 * 1000;
const DEGREES_PATTERN = /^-?\d{1,3}(\.\d{1,10})?$/;
const UPLOAD_LIMIT = 500;
export const UPLOAD_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;
export const DISPLAY_MAX_BYTES = 5 * 1024 * 1024;
export const FORM_OVERHEAD_BYTES = 64 * 1024;
const UPLOAD_BODY_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;
const SMALL_COPIES_BODY_MAX_BYTES = THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;
export const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);

function logFlagEmailFailure(error: unknown): void {
  console.error(`flagged photo email failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

function logLimitEmailFailure(error: unknown): void {
  console.error(`limit emails failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

export type Sender = { isHost: boolean; name: string; existingGuestId: string | null };

// The person adding a photo, or the response that turns them away.
export async function parseSender(request: Request, env: Env, event: OpenEvent): Promise<Sender | Response> {
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  return { isHost, name, existingGuestId: guestId(request, event.share_token) };
}

export function refuseOverLimit(checks: UploadChecks): Response | null {
  if (checks.recent.n < UPLOAD_LIMIT) return null;
  return badRequest(`You’ve added ${UPLOAD_LIMIT} photos in the last hour. Please wait a little and try again.`, 429);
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
  const original = form.get("original");
  const sendsSmallCopiesFirst = !(original instanceof File) && form.has("original_hash");
  if (sendsSmallCopiesFirst) return uploadSmallCopies(env, ctx, event, sender, form, declaredBytes);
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

  const otherEventsAlbum = refuseOtherEventsAlbum(checks, event);
  if (otherEventsAlbum) return otherEventsAlbum;

  const upload: Upload = { id: crypto.randomUUID(), contentType: original.type, originalBytes: original.size, contentHash, awaitingOriginal: false, width, height, takenAt, coordinates, readThumb: async () => thumb };
  return recordPhoto(env, ctx, event, sender, upload, checks, (photo) => storeNewPhoto(env, photo, { original, thumb, display }));
}

type SmallCopies = { contentHash: string; contentType: string; originalBytes: number; thumb: File; display: File };

function parseSmallCopies(form: FormData): SmallCopies | Response {
  const contentHash = parseHash(form.get("original_hash"));
  const contentType = String(form.get("type") ?? "");
  const thumb = form.get("thumb");
  const display = form.get("display");
  if (contentHash === null) return badRequest("Missing photo hash.");
  if (!(thumb instanceof File) || !(display instanceof File)) return badRequest("Missing photo.");
  const isJpegCopies = thumb.type === "image/jpeg" && display.type === "image/jpeg";
  if (!IMAGE_TYPES.has(contentType) || !isJpegCopies) return badRequest("Only images are allowed.", 415);
  const originalBytes = byteCount(form.get("original_bytes"));
  const wrongSize = refuseWrongSize({ original: originalBytes, thumb: thumb.size, display: display.size });
  if (wrongSize) return wrongSize;
  return { contentHash, contentType, originalBytes, thumb, display };
}

// The first of two steps: the photo is added from its thumbnail and display copy, and its original follows on its own route.
async function uploadSmallCopies(env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, sender: Sender, form: FormData, bodyBytes: number): Promise<Response> {
  if (!isSmallCopiesFirstOn(env)) return Response.json({ sendWhole: true }, { status: 409 });
  if (bodyBytes > SMALL_COPIES_BODY_MAX_BYTES) return badRequest("Send the full-size photo separately.", 413);
  const copies = parseSmallCopies(form);
  if (copies instanceof Response) return copies;

  const albumField = String(form.get("album") ?? "");
  const limitGuestId = sender.isHost ? null : sender.existingGuestId;
  const checks = await uploadChecks(env, event.id, limitGuestId, Date.now() - UPLOAD_LIMIT_WINDOW_MS, albumField ? Number(albumField) : null, copies.contentHash);
  const refusal = refuseOverLimit(checks) ?? refuseOtherEventsAlbum(checks, event);
  if (refusal) return refusal;

  const { contentHash, contentType, originalBytes, thumb, display } = copies;
  const upload: Upload = {
    id: crypto.randomUUID(),
    contentType,
    originalBytes,
    contentHash,
    awaitingOriginal: true,
    width: pixelCount(form.get("width")),
    height: pixelCount(form.get("height")),
    takenAt: takenAtMillis(form.get("taken_at"), Date.now()),
    coordinates: parseCoordinates(form.get("latitude"), form.get("longitude")),
    readThumb: async () => thumb,
  };
  return recordPhoto(env, ctx, event, sender, upload, checks, (photo) => storeNewPhoto(env, photo, { original: null, thumb, display }));
}

export type Upload = Pick<NewPhoto, "id" | "contentType" | "originalBytes" | "contentHash" | "awaitingOriginal" | "width" | "height" | "takenAt" | "coordinates"> & { readThumb: () => Promise<Blob> };

// Every photo goes through here, however its files reached R2: plan limits, the host's approval, the AI check and duplicates.
export async function recordPhoto(
  env: Env,
  ctx: Pick<ExecutionContext, "waitUntil">,
  event: OpenEvent,
  { isHost, name, existingGuestId }: Sender,
  upload: Upload,
  checks: UploadChecks,
  store: (photo: NewPhoto) => Promise<PhotoCopy | null>,
): Promise<Response> {
  const token = event.share_token;
  const { readThumb, ...details } = upload;
  // The host may have removed the album since the guest opened the page. The photo still counts, without an album.
  const albumId = checks.album?.id ?? null;

  const pending = event.approval_required === 1 && !isHost;
  const gid = existingGuestId ?? crypto.randomUUID();
  const counted = isHost ? null : await countUploader(env, event.id, gid);
  const visibility = counted?.visibility ?? "shown";
  if (counted?.canTripLimitEmail) ctx.waitUntil(emailHostAtLimits(env, event.id).catch(logLimitEmailFailure));
  const needsAiCheck = event.flag_photos === 1 && !isHost && !pending && !checks.copy;
  const aiCheck = needsAiCheck ? readThumb().then((thumb) => checkPhoto(env, event.id, thumb)) : Promise.resolve(null);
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
      held: visibility === "held",
      flag: aiCheck,
    }));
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
  const awaitingOriginal = stored ? stored.awaiting_original === 1 : upload.awaitingOriginal;
  const created = Response.json({ id, pending: isPending, awaitingOriginal, saveName: downloadName(event.name, id, contentType), ...inAlbum(filedIn) }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return created;
}

function inAlbum(albumId: number | null): { album?: string } {
  return albumId === null ? {} : { album: String(albumId) };
}

// Lets the page skip sending a file the event already has: the guest becomes an uploader of the stored copy.
export async function claimKnownPhoto(request: Request, env: Env, event: OpenEvent, emit: Emit): Promise<Response> {
  const token = event.share_token;
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const { isHost, existingGuestId } = sender;

  const data: unknown = await request.json().catch(() => null);
  const hash = parseHash(data && typeof data === "object" && "hash" in data ? data.hash : null);
  if (hash === null) return badRequest("Missing photo hash.");
  const album = data && typeof data === "object" && "album" in data ? data.album : null;
  const albumId = typeof album === "string" && /^\d{1,15}$/.test(album) ? Number(album) : null;

  const copy = await findCopy(env, event.id, hash);
  if (!copy) return Response.json({ known: false });

  const gid = existingGuestId ?? crypto.randomUUID();
  const filedIn = await addUploader(env, copy.id, event.id, gid, albumId);
  const isShown = isHost || (await countUploader(env, event.id, gid)).visibility === "shown";
  if (isShown) await releaseHeld(env, copy.id, event.id);
  if (!isHost) emit("guestContributed", { eventId: event.id });
  const found = Response.json({ known: true, id: copy.id, pending: copy.approved === 0, awaitingOriginal: copy.awaiting_original === 1, saveName: downloadName(event.name, copy.id, copy.content_type), ...inAlbum(filedIn) });
  if (!existingGuestId) found.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return found;
}

export function parseHash(value: unknown): string | null {
  return typeof value === "string" && SHA256_HEX_PATTERN.test(value) ? value : null;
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

export function refuseWrongSize({ original, thumb, display }: UploadedSizes): Response | null {
  const fits = (bytes: number, max: number) => bytes > 0 && bytes <= max;
  if (!fits(original, PHOTO_MAX_BYTES)) return badRequest("Photos must be under 25 MB.", 413);
  if (!fits(thumb, THUMB_MAX_BYTES)) return badRequest("Thumbnail is too large.", 413);
  if (!fits(display, DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);
  return null;
}

// Zero, which no file may be, when the value isn't a whole number.
export function byteCount(value: unknown): number {
  return typeof value === "string" && /^\d{1,9}$/.test(value) ? Number(value) : 0;
}

export async function sha256Hex(data: ReadableStream<Uint8Array>): Promise<string> {
  const stream = new crypto.DigestStream("SHA-256");
  await data.pipeTo(stream);
  const digest = await stream.digest;
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
