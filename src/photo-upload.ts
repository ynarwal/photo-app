import { PHOTO_MAX_BYTES } from "./features/event-page";
import { guestId, guestIdSetCookie } from "./core/event";
import { findEvent } from "./core/queries";
import { eventHost, actingName } from "./core/host-session";
import { badRequest, notFound } from "./core/html";
import { downloadName } from "./core/photos";
import { countGuest, countUploader, emailHostAtLimits } from "./plans";

export const KNOWN_PHOTO_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/known$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const PIXEL_MAX = 100_000;
const TAKEN_AT_MIN = Date.UTC(2000, 0, 1);
const TAKEN_AT_FUTURE_MS = 24 * 60 * 60 * 1000;
const UPLOAD_LIMIT = 500;
const UPLOAD_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;
const DISPLAY_MAX_BYTES = 5 * 1024 * 1024;
const FORM_OVERHEAD_BYTES = 64 * 1024;
const UPLOAD_BODY_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);

export async function uploadPhoto(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);

  const existingGuestId = guestId(request, token);
  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > UPLOAD_BODY_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);

  const form = await request.formData();
  const original = form.get("original");
  const thumb = form.get("thumb");
  const displayField = form.get("display");
  const display = displayField instanceof File ? displayField : null;
  const albumField = String(form.get("album") ?? "");
  const width = pixelCount(form.get("width"));
  const height = pixelCount(form.get("height"));
  const takenAt = takenAtMillis(form.get("taken_at"), Date.now());

  // A NULL parameter makes a read match nothing, so all three always run in one batch.
  const hashable = original instanceof File && original.size > 0 && original.size <= PHOTO_MAX_BYTES;
  const contentHash = hashable ? await sha256Hex(original.stream()) : null;
  const limitGuestId = isHost ? null : existingGuestId;
  const [recentRows, albumRows, copyRows] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND guest_id = ? AND created_at > ?").bind(
      event.id,
      limitGuestId,
      Date.now() - UPLOAD_LIMIT_WINDOW_MS,
    ),
    env.DB.prepare("SELECT id FROM albums WHERE id = ? AND event_id = ?").bind(albumField ? Number(albumField) : null, event.id),
    env.DB.prepare("SELECT id, approved, content_type FROM photos WHERE event_id = ? AND content_hash = ?").bind(event.id, contentHash),
  ]);

  const recent = recentRows!.results[0] as { n: number };
  if (recent.n >= UPLOAD_LIMIT) return badRequest(`You’ve added ${UPLOAD_LIMIT} photos in the last hour. Please wait a little and try again.`, 429);
  if (!(original instanceof File) || !(thumb instanceof File)) return badRequest("Missing photo.");
  if (!IMAGE_TYPES.has(original.type) || thumb.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (display && display.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);
  if (display && (display.size === 0 || display.size > DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);

  let albumId: number | null = null;
  if (albumField) {
    const album = albumRows!.results[0] as { id: number } | undefined;
    if (!album) return badRequest("Unknown album.");
    albumId = album.id;
  }

  const pending = event.approval_required === 1 && !isHost;
  const gid = existingGuestId ?? crypto.randomUUID();
  const visibility = isHost ? "shown" : await countUploader(env, event.id, gid);
  const findCopy = () =>
    env.DB.prepare("SELECT id, approved, content_type FROM photos WHERE event_id = ? AND content_hash = ?")
      .bind(event.id, contentHash)
      .first<{ id: string; approved: number; content_type: string }>();
  const uploaderRow = (photoId: string) =>
    env.DB.prepare(
      "INSERT OR IGNORE INTO photo_uploaders (photo_id, guest_id) SELECT id, ? FROM photos WHERE id = ? AND event_id = ? AND guest_id IS NOT ?",
    ).bind(gid, photoId, event.id, gid);
  let id = crypto.randomUUID();
  let isPending = pending;
  let contentType = original.type;
  let needsUploaderRow = true;
  const originalKey = `events/${event.id}/${id}/original`;
  const thumbKey = `events/${event.id}/${id}/thumb`;
  const displayKey = `events/${event.id}/${id}/display`;
  const copy = copyRows!.results[0] as { id: string; approved: number; content_type: string } | undefined;
  if (copy) {
    id = copy.id;
    isPending = copy.approved === 0;
    contentType = copy.content_type;
  } else {
    const puts = [
      env.PHOTOS.put(originalKey, original.stream(), { httpMetadata: { contentType: original.type }, ...(contentHash === null ? {} : { sha256: contentHash }) }),
      env.PHOTOS.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
      display ? env.PHOTOS.put(displayKey, display.stream(), { httpMetadata: { contentType: "image/jpeg" } }) : null,
    ];
    try {
      await Promise.all(puts);
      const [inserted] = await env.DB.batch([
        env.DB.prepare(
          "INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved, content_hash, original_bytes, width, height, taken_at, held) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(id, event.id, name, original.type, Date.now(), albumId, gid, pending ? 0 : 1, contentHash, original.size, width, height, takenAt, visibility === "held" ? 1 : 0),
        uploaderRow(id),
      ]);
      // Lost the race: our uploader row matched nothing, so the winner needs one.
      needsUploaderRow = inserted!.meta.changes === 0;
      if (needsUploaderRow) {
        await env.PHOTOS.delete([originalKey, thumbKey, displayKey]);
        const winner = await findCopy();
        id = winner!.id;
        isPending = winner!.approved === 0;
        contentType = winner!.content_type;
      }
    } catch (err) {
      // Promise.all rejects early; let the other writes land so the delete removes them.
      await Promise.allSettled(puts);
      await env.PHOTOS.delete([originalKey, thumbKey, displayKey]);
      throw err;
    }
  }
  if (needsUploaderRow) await uploaderRow(id).run();
  const created = Response.json({ id, pending: isPending, saveName: downloadName(event.name, id, contentType) }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return created;
}

// Lets the page skip sending a file the event already has: the guest becomes an uploader of the stored copy.
export async function claimKnownPhoto(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);

  const data: unknown = await request.json().catch(() => null);
  const hash = data && typeof data === "object" && "hash" in data ? data.hash : null;
  if (typeof hash !== "string" || !SHA256_HEX_PATTERN.test(hash)) return badRequest("Missing photo hash.");

  const copy = await env.DB.prepare("SELECT id, approved, content_type FROM photos WHERE event_id = ? AND content_hash = ?")
    .bind(event.id, hash)
    .first<{ id: string; approved: number; content_type: string }>();
  if (!copy) return Response.json({ known: false });

  const existingGuestId = guestId(request, token);
  const gid = existingGuestId ?? crypto.randomUUID();
  const claim = env.DB.prepare(
    "INSERT OR IGNORE INTO photo_uploaders (photo_id, guest_id) SELECT id, ? FROM photos WHERE id = ? AND event_id = ? AND guest_id IS NOT ?",
  ).bind(gid, copy.id, event.id, gid);
  await env.DB.batch(isHost ? [claim] : [claim, countGuest(env, event.id, gid)]);
  if (!isHost) await emailHostAtLimits(env, event.id);
  const found = Response.json({ known: true, id: copy.id, pending: copy.approved === 0, saveName: downloadName(event.name, copy.id, copy.content_type) });
  if (!existingGuestId) found.headers.append("set-cookie", guestIdSetCookie(token, gid));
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

async function sha256Hex(data: ReadableStream<Uint8Array>): Promise<string> {
  const stream = new crypto.DigestStream("SHA-256");
  await data.pipeTo(stream);
  const digest = await stream.digest;
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
