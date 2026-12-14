import { guestbookEntries } from "./guestbook";
import { zipLength, zipStream, type ZipEntry } from "./zip";
import { removePhoto } from "./host";
import { EVENT_PATH_PATTERN, PHOTO_MAX_BYTES, SELECTION_MAX } from "./event-page";
import { COMMENT_MAX } from "./event-viewer";
import { eventHost, type EventHost } from "./auth";
import { badRequest, notFound } from "./html";
import { actingName, findEvent, guestId, guestIdSetCookie, takePreloadedPhoto } from "./access";
import { EVENT_COLUMNS, EVENT_LIVE, type EventRow } from "./expiry";
import { isRevealed, parseReveal, seesEveryone, type RevealColumns } from "./reveal";

const PHOTO_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/delete$/;
const BULK_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/delete$/;
const DELETE_BY_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/delete-by$/;
const PHOTO_ID_PATTERN = /^[0-9a-f-]{36}$/;
const ALBUM_NAME_MAX = 50;
const ALBUMS_PATH_PATTERN = /^\/e\/([^/]+)\/albums(?:\/(\d+)\/(rename|delete))?$/;
const COMMENTS_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments$/;
const COMMENT_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments\/(\d+)\/delete$/;
const STAR_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/star$/;
const COVER_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/cover$/;
const PHOTO_ALBUM_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/album$/;
const PHOTO_REPORT_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/report$/;
const LIKE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/like$/;
const PHOTO_FILE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/(thumb|display|original)$/;
const KNOWN_PHOTO_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/known$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/photos\.zip$/;
const DOWNLOAD_PATH_PATTERN = /^\/download\/([0-9a-f]{32})\.zip$/;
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
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif" };

const NOINDEX = "noindex, noimageindex";

export async function photoRoute(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const isWrite = request.method === "POST" || request.method === "DELETE";

  const bulkDeleteMatch = BULK_DELETE_PATH_PATTERN.exec(path);
  if (bulkDeleteMatch) return request.method === "POST" ? deleteSelectedPhotos(request, env, bulkDeleteMatch[1]!) : notFound();
  const deleteByMatch = DELETE_BY_PATH_PATTERN.exec(path);
  if (deleteByMatch) return request.method === "POST" ? deleteAllBy(request, env, deleteByMatch[1]!) : notFound();
  const deleteMatch = PHOTO_DELETE_PATH_PATTERN.exec(path);
  if (deleteMatch) {
    return request.method === "POST" ? deletePhoto(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
  }
  const albumsMatch = ALBUMS_PATH_PATTERN.exec(path);
  if (albumsMatch) return manageAlbums(request, env, albumsMatch[1]!, albumsMatch[2], albumsMatch[3]);
  const commentsMatch = COMMENTS_PATH_PATTERN.exec(path);
  if (commentsMatch) {
    const [, t, id] = commentsMatch;
    if (request.method === "GET") return listComments(request, env, t!, id!);
    return request.method === "POST" ? addComment(request, env, t!, id!) : notFound();
  }
  const commentDeleteMatch = COMMENT_DELETE_PATH_PATTERN.exec(path);
  if (commentDeleteMatch) {
    const [, t, id, cid] = commentDeleteMatch;
    return request.method === "POST" ? deleteComment(request, env, t!, id!, cid!) : notFound();
  }
  const starMatch = STAR_PATH_PATTERN.exec(path);
  if (starMatch) return isWrite ? starPhoto(request, env, starMatch[1]!, starMatch[2]!) : notFound();
  const coverMatch = COVER_PATH_PATTERN.exec(path);
  if (coverMatch) return request.method === "POST" ? coverPhoto(request, env, coverMatch[1]!, coverMatch[2]!) : notFound();
  const photoAlbumMatch = PHOTO_ALBUM_PATH_PATTERN.exec(path);
  if (photoAlbumMatch) return request.method === "POST" ? moveToAlbum(request, env, photoAlbumMatch[1]!, photoAlbumMatch[2]!) : notFound();
  const reportMatch = PHOTO_REPORT_PATH_PATTERN.exec(path);
  if (reportMatch) return request.method === "POST" ? reportPhoto(request, env, reportMatch[1]!, reportMatch[2]!) : notFound();
  const likeMatch = LIKE_PATH_PATTERN.exec(path);
  if (likeMatch) {
    const [, t, id] = likeMatch;
    if (request.method === "GET") return listLikers(request, env, t!, id!);
    return isWrite ? likePhoto(request, env, t!, id!) : notFound();
  }
  const knownMatch = KNOWN_PHOTO_PATH_PATTERN.exec(path);
  if (knownMatch) return request.method === "POST" ? claimKnownPhoto(request, env, knownMatch[1]!) : notFound();
  const zipMatch = ZIP_PATH_PATTERN.exec(path);
  if (zipMatch) return request.method === "GET" ? downloadAll(request, env, zipMatch[1]!, url.searchParams.get("ids")) : notFound();
  const downloadMatch = DOWNLOAD_PATH_PATTERN.exec(path);
  if (downloadMatch) return request.method === "GET" ? downloadByToken(env, downloadMatch[1]!) : notFound();
  const fileMatch = PHOTO_FILE_PATH_PATTERN.exec(path);
  if (fileMatch) {
    const download = url.searchParams.has("download");
    return request.method === "GET" ? photoFile(request, env, fileMatch[1]!, fileMatch[2]!, fileMatch[3]!, download) : notFound();
  }
  const uploadMatch = EVENT_PATH_PATTERN.exec(path);
  if (uploadMatch?.[2] === "/photos") return request.method === "POST" ? uploadPhoto(request, env, uploadMatch[1]!) : notFound();
  return null;
}

async function uploadPhoto(request: Request, env: Env, token: string): Promise<Response> {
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
      env.PHOTOS.put(originalKey, original.stream(), { httpMetadata: { contentType: original.type }, sha256: contentHash ?? undefined }),
      env.PHOTOS.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
      display ? env.PHOTOS.put(displayKey, display.stream(), { httpMetadata: { contentType: "image/jpeg" } }) : null,
    ];
    try {
      await Promise.all(puts);
      const [inserted] = await env.DB.batch([
        env.DB.prepare(
          "INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved, content_hash, original_bytes, width, height, taken_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(id, event.id, name, original.type, Date.now(), albumId, gid, pending ? 0 : 1, contentHash, original.size, width, height, takenAt),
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
async function claimKnownPhoto(request: Request, env: Env, token: string): Promise<Response> {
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
  await env.DB.prepare(
    "INSERT OR IGNORE INTO photo_uploaders (photo_id, guest_id) SELECT id, ? FROM photos WHERE id = ? AND event_id = ? AND guest_id IS NOT ?",
  )
    .bind(gid, copy.id, event.id, gid)
    .run();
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

async function manageAlbums(request: Request, env: Env, token: string, id: string | undefined, action: string | undefined): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can manage albums.", 403);
  if (action === "delete") {
    const [, deleted] = await env.DB.batch([
      env.DB.prepare("UPDATE photos SET album_id = NULL WHERE album_id = ? AND event_id = ?").bind(Number(id), host.eventId),
      env.DB.prepare("DELETE FROM albums WHERE id = ? AND event_id = ?").bind(Number(id), host.eventId),
    ]);
    return deleted!.meta.changes === 0 ? notFound() : new Response(null, { status: 204 });
  }
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "name" in data ? data.name : null;
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return badRequest("Enter an album name.");
  if (name.length > ALBUM_NAME_MAX) return badRequest(`Album names must be ${ALBUM_NAME_MAX} characters or fewer.`);
  if (action === "rename") {
    const renamed = await env.DB.prepare("UPDATE albums SET name = ? WHERE id = ? AND event_id = ?").bind(name, Number(id), host.eventId).run();
    return renamed.meta.changes === 0 ? notFound() : Response.json({ id: Number(id), name });
  }
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(host.eventId, name, Date.now())
    .first<{ id: number }>();
  return Response.json({ id: row!.id, name }, { status: 201 });
}

async function canView(request: Request, env: Env, event: EventRow & RevealColumns, id: string): Promise<{ contentType: string } | null> {
  const gid = guestId(request, event.share_token);
  const preloaded = takePreloadedPhoto(env, id);
  const photo =
    preloaded !== undefined
      ? preloaded && { ...preloaded, reveal_mode: event.reveal_mode, reveal_at: event.reveal_at }
      : await env.DB.prepare(
          "SELECT photos.approved, photos.guest_id, photos.content_type, events.reveal_mode, events.reveal_at, EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3) AS is_co_uploader FROM photos JOIN events ON events.id = photos.event_id WHERE photos.id = ?1 AND photos.event_id = ?2",
        )
          .bind(id, event.id, gid)
          .first<{ approved: number; guest_id: string | null; content_type: string; is_co_uploader: number } & RevealColumns>();
  if (!photo) return null;
  const allowed = { contentType: photo.content_type };
  const isPublic = photo.approved === 1 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

async function likePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  if (!(await canView(request, env, event, id))) return notFound();
  const liked = request.method === "POST";
  const change = liked
    ? env.DB.prepare("INSERT OR IGNORE INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, ?)").bind(id, name, Date.now())
    : env.DB.prepare("DELETE FROM likes WHERE photo_id = ? AND guest_name = ?").bind(id, name);
  const [, count] = await env.DB.batch<{ n: number }>([
    change,
    env.DB.prepare("SELECT COUNT(*) AS n FROM likes WHERE photo_id = ?").bind(id),
  ]);
  return Response.json({ liked, count: count!.results[0]!.n });
}

async function reportPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!(await canView(request, env, event, id))) return notFound();
  const name = await actingName(request, env, event);
  const gid = guestId(request, token);
  if (!name || !gid) return badRequest("Enter your name first.", 403);
  const isOwn = await env.DB.prepare(
    "SELECT 1 AS ok FROM photos WHERE id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))",
  )
    .bind(id, gid)
    .first();
  if (isOwn) return badRequest("You can’t report your own photo.");
  await env.DB.prepare("INSERT OR IGNORE INTO photo_reports (photo_id, guest_id, created_at) VALUES (?, ?, ?)")
    .bind(id, gid, Date.now())
    .run();
  return new Response(null, { status: 204 });
}

async function listLikers(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT guest_name FROM likes WHERE photo_id = ? ORDER BY created_at DESC, rowid DESC")
    .bind(id)
    .all<{ guest_name: string }>();
  const names = rows.results.map((row) => row.guest_name.trim().split(/\s+/)[0]!);
  return Response.json({ names });
}

async function starPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can highlight photos.", 403);
  const starred = request.method === "POST";
  const changed = await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ? AND event_id = ?")
    .bind(starred ? Date.now() : null, id, host.eventId)
    .run();
  if (changed.meta.changes === 0) return notFound();
  return Response.json({ starred });
}

async function coverPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can choose the cover photo.", 403);
  const changed = await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ? AND EXISTS (SELECT 1 FROM photos WHERE id = ? AND event_id = ? AND approved = 1)")
    .bind(id, host.eventId, id, host.eventId)
    .run();
  if (changed.meta.changes === 0) return notFound();
  return new Response(null, { status: 204 });
}

async function moveToAlbum(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can move photos between albums.", 403);
  const photo = await env.DB.prepare("SELECT id FROM photos WHERE id = ? AND event_id = ?").bind(id, host.eventId).first();
  if (!photo) return notFound();
  const data: unknown = await request.json().catch(() => null);
  const album = data && typeof data === "object" && "album" in data ? data.album : undefined;
  const isAlbumId = typeof album === "number" && Number.isInteger(album);
  if (!isAlbumId && album !== null) return badRequest("Choose an album.");
  if (isAlbumId) {
    const found = await env.DB.prepare("SELECT id FROM albums WHERE id = ? AND event_id = ?").bind(album, host.eventId).first();
    if (!found) return notFound();
  }
  await env.DB.prepare("UPDATE photos SET album_id = ? WHERE id = ? AND event_id = ?").bind(album, id, host.eventId).run();
  return Response.json({ album });
}

async function photoInEvent(request: Request, env: Env, token: string, id: string): Promise<{ event: EventRow } | null> {
  const event = await findEvent(token, env);
  if (!event) return null;
  return (await canView(request, env, event, id)) ? { event } : null;
}

async function listComments(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT id, guest_name, body, created_at FROM comments WHERE photo_id = ? ORDER BY id").bind(id).all();
  return Response.json({ comments: rows.results });
}

async function addComment(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const found = await photoInEvent(request, env, token, id);
  if (!found) return notFound();
  const name = await actingName(request, env, found.event);
  if (!name) return badRequest("Enter your name first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "body" in data ? data.body : null;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return badRequest("Write a comment first.");
  if (body.length > COMMENT_MAX) return badRequest(`Comments must be ${COMMENT_MAX} characters or fewer.`);
  const createdAt = Date.now();
  const row = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(id, name, body, createdAt)
    .first<{ id: number }>();
  return Response.json({ id: row!.id, guest_name: name, body, created_at: createdAt }, { status: 201 });
}

async function deleteComment(request: Request, env: Env, token: string, id: string, commentId: string): Promise<Response> {
  const found = await photoInEvent(request, env, token, id);
  if (!found) return notFound();
  const host = await eventHost(request, env, found.event);
  if (!host) return badRequest("Only the host can delete comments.", 403);
  const deleted = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = ?)")
    .bind(Number(commentId), id, host.eventId)
    .run();
  if (deleted.meta.changes === 0) return notFound();
  return new Response(null, { status: 204 });
}

async function deleteSelectedPhotos(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const body = await request.json().catch(() => null);
  const ids: unknown = body && typeof body === "object" ? (body as { ids?: unknown }).ids : null;
  const isValid = Array.isArray(ids) && ids.length > 0 && ids.length <= SELECTION_MAX && ids.every((id) => typeof id === "string" && PHOTO_ID_PATTERN.test(id));
  if (!isValid) return badRequest(`Select between 1 and ${SELECTION_MAX} photos.`);
  const host = await eventHost(request, env, event);
  const gid = guestId(request, token);

  const deleted: string[] = [];
  for (const id of new Set(ids as string[])) {
    const res = await deleteAllowed(env, event, host, gid, id);
    if (res.status === 204) deleted.push(id);
  }
  return Response.json({ deleted });
}

async function deleteAllBy(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can delete a guest’s photos.", 403);
  const body = await request.json().catch(() => null);
  const name = body && typeof body === "object" ? (body as { name?: unknown }).name : null;
  if (typeof name !== "string" || name === "") return badRequest("Say whose photos to delete.");

  const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND guest_name = ?").bind(host.eventId, name).all<{ id: string }>();
  for (const row of rows.results) await removePhoto(env, event, row.id);
  return Response.json({ deleted: rows.results.length });
}

async function deletePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  return deleteAllowed(env, event, host, guestId(request, token), id);
}

async function deleteAllowed(env: Env, event: EventRow, host: EventHost | null, gid: string | null, id: string): Promise<Response> {
  if (host) return removePhoto(env, event, id);

  const denied = () => badRequest("Only the host or the uploader can delete a photo.", 403);
  if (!gid) return denied();
  const isFirstUploader = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND guest_id = ?")
    .bind(id, event.id, gid)
    .first();
  if (isFirstUploader) return removePhoto(env, event, id);

  // A co-uploader only drops their own claim; the first uploader's photo stays.
  const dropped = await env.DB.prepare(
    "DELETE FROM photo_uploaders WHERE guest_id = ?1 AND photo_id IN (SELECT id FROM photos WHERE id = ?2 AND event_id = ?3)",
  )
    .bind(gid, id, event.id)
    .run();
  if (dropped.meta.changes === 0) return denied();
  return new Response(null, { status: 204 });
}

export function slug(text: string, fallback: string): string {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return [...words].slice(0, 40).join("").replace(/-$/, "") || fallback;
}

export function attachmentHeader(filename: string): string {
  const asciiName = filename.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9.]+/g, "-").replace(/^-+/, "");
  const wellFormed = filename.replace(/\p{Cs}/gu, "�");
  // encodeURIComponent leaves ' ( ) * alone, but RFC 5987 doesn't allow them.
  const encoded = encodeURIComponent(wellFormed).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
}

async function downloadByToken(env: Env, token: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE download_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<EventRow>();
  if (!event) return notFound();
  return zipResponse(env, event, null, { everyone: true, guestId: null });
}

async function downloadAll(request: Request, env: Env, token: string, ids: string | null): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  const viewer = { everyone: await seesEveryone(request, env, event), guestId: guestId(request, token) };
  const host = await eventHost(request, env, event);
  const extras = host && selected === null ? await guestbookEntries(env, event, "guestbook/") : [];
  return zipResponse(env, event, selected, viewer, extras);
}

async function originalSizes(env: Env, eventId: number): Promise<Map<string, number>> {
  const prefix = `events/${eventId}/`;
  const sizes = new Map<string, number>();
  let cursor: string | undefined;
  do {
    const page = await env.PHOTOS.list({ prefix, cursor });
    for (const object of page.objects) {
      const [id, kind] = object.key.slice(prefix.length).split("/");
      if (kind === "original" && id) sizes.set(id, object.size);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return sizes;
}

async function zipResponse(env: Env, event: EventRow, selected: string[] | null, viewer: { everyone: boolean; guestId: string | null }, extras: ZipEntry[] = []): Promise<Response> {
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const filter = selected ? ` AND id IN (${selected.map(() => "?").join(",")})` : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, COALESCE(taken_at, created_at) AS at FROM photos WHERE event_id = ? AND approved = 1 AND (? = 1 OR guest_id = ? OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?))${filter} ORDER BY created_at, rowid`,
  )
    .bind(event.id, viewer.everyone ? 1 : 0, viewer.guestId, viewer.guestId, ...(selected ?? []))
    .all<{ id: string; guest_name: string; content_type: string; at: number }>();
  const sizes = await originalSizes(env, event.id);
  const entries = photos.results.map((p) => ({
    size: sizes.get(p.id),
    name: `${slug(p.guest_name, "guest")}-${new Date(p.at).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${p.id.slice(0, 8)}.${EXTENSIONS[p.content_type] ?? "jpg"}`,
    time: p.at,
    open: async () => (await env.PHOTOS.get(`events/${event.id}/${p.id}/original`))?.body ?? null,
  }));
  const all = [...entries, ...extras];
  const length = zipLength(all);
  return new Response(zipStream(all), {
    headers: {
      ...(length === null ? {} : { "content-length": String(length) }),
      "content-type": "application/zip",
      "content-disposition": attachmentHeader(`${slug(event.name, "event")}.zip`),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": NOINDEX,
    },
  });
}

export function downloadName(eventName: string, id: string, contentType: string): string {
  return `${slug(eventName, "photo")}-${id.slice(0, 8)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}

function fileHeaders(object: R2Object, attachment: string | null): Record<string, string> {
  return {
    ...(attachment ? { "content-disposition": attachment } : {}),
    etag: object.httpEtag,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "x-robots-tag": NOINDEX,
  };
}

type ByteRange ={ offset: number; length: number };

// Single "bytes=a-b", "bytes=a-" or "bytes=-n" ranges. Anything else is ignored (null) or unsatisfiable.
function parseRange(header: string, size: number): ByteRange | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return null;
  if (first === "") {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return "unsatisfiable";
    const length = Math.min(suffix, size);
    return { offset: size - length, length };
  }
  const start = Number(first);
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  const isSatisfiable = start < size && start <= end;
  if (!isSatisfiable) return "unsatisfiable";
  return { offset: start, length: end - start + 1 };
}

async function photoFile(request: Request, env: Env, token: string, id: string, kind: string, download: boolean): Promise<Response> {
  const timings = { db: 0, r2: 0 };
  const response = await photoFileTimed(request, env, token, id, kind, download, timings);
  response.headers.set("server-timing", `db;dur=${timings.db}, r2;dur=${timings.r2}`);
  return response;
}

async function photoFileTimed(
  request: Request,
  env: Env,
  token: string,
  id: string,
  kind: string,
  download: boolean,
  timings: { db: number; r2: number },
): Promise<Response> {
  const dbStart = Date.now();
  const event = await findEvent(token, env);
  const photo = event ? await canView(request, env, event, id) : null;
  timings.db = Date.now() - dbStart;
  if (!event || !photo) return notFound();
  const rangeHeader = request.headers.get("range");
  if (kind === "original" && rangeHeader) {
    const originalKey = `events/${event.id}/${id}/original`;
    const headStart = Date.now();
    const head = await env.PHOTOS.head(originalKey);
    timings.r2 += Date.now() - headStart;
    if (!head) return notFound();
    const range = parseRange(rangeHeader, head.size);
    if (range === "unsatisfiable") {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}`, "accept-ranges": "bytes" } });
    }
    if (range) {
      const rangedStart = Date.now();
      const ranged = await env.PHOTOS.get(originalKey, { range, onlyIf: request.headers });
      timings.r2 += Date.now() - rangedStart;
      if (!ranged) return notFound();
      const rangedHeaders = fileHeaders(ranged, download ? attachmentHeader(downloadName(event.name, id, photo.contentType)) : null);
      if (!("body" in ranged)) return new Response(null, { status: 304, headers: rangedHeaders });
      return new Response((ranged as R2ObjectBody).body, {
        status: 206,
        headers: {
          ...rangedHeaders,
          "content-type": photo.contentType,
          "content-range": `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`,
          "content-length": String(range.length),
        },
      });
    }
  }
  const getStart = Date.now();
  const displayObject = kind === "display" ? await env.PHOTOS.get(`events/${event.id}/${id}/display`, { onlyIf: request.headers }) : null;
  const object =
    displayObject ??
    (await env.PHOTOS.get(`events/${event.id}/${id}/${kind === "display" ? "original" : kind}`, { onlyIf: request.headers }));
  timings.r2 += Date.now() - getStart;
  if (!object) return notFound();
  const isJpegCopy = kind === "thumb" || displayObject !== null;
  const attachment = download && kind === "original" ? attachmentHeader(downloadName(event.name, id, photo.contentType)) : null;
  const headers = fileHeaders(object, attachment);
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  return new Response((object as R2ObjectBody).body, {
    headers: { ...headers, "content-type": isJpegCopy ? "image/jpeg" : photo.contentType, "content-length": String(object.size) },
  });
}
