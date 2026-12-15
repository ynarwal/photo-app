import { SELECTION_MAX } from "./event-body";
import { COMMENT_MAX } from "./event-viewer";
import { guestId, type EventRow } from "./core/event";
import { findEvent, type OpenEvent } from "./core/queries";
import { eventHost, actingName, type EventHost } from "./core/host-session";
import { badRequest, notFound } from "./core/html";
import { canView } from "./photo-files";

export const PHOTO_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/delete$/;
export const BULK_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/delete$/;
export const DELETE_BY_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/delete-by$/;
const PHOTO_ID_PATTERN = /^[0-9a-f-]{36}$/;
const ALBUM_NAME_MAX = 50;
export const ALBUMS_PATH_PATTERN = /^\/e\/([^/]+)\/albums(?:\/(\d+)\/(rename|delete))?$/;
export const COMMENTS_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments$/;
export const COMMENT_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments\/(\d+)\/delete$/;
export const STAR_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/star$/;
export const COVER_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/cover$/;
export const PHOTO_ALBUM_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/album$/;
export const PHOTO_REPORT_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/report$/;
export const LIKE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/like$/;

export async function manageAlbums(request: Request, env: Env, token: string, id: string | undefined, action: string | undefined): Promise<Response> {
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

export async function likePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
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

export async function reportPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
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

export async function listLikers(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT guest_name FROM likes WHERE photo_id = ? ORDER BY created_at DESC, rowid DESC")
    .bind(id)
    .all<{ guest_name: string }>();
  const names = rows.results.map((row) => row.guest_name.trim().split(/\s+/)[0]!);
  return Response.json({ names });
}

export async function starPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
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

export async function coverPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can choose the cover photo.", 403);
  const changed = await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ? AND EXISTS (SELECT 1 FROM photos WHERE id = ? AND event_id = ? AND approved = 1 AND held = 0)")
    .bind(id, host.eventId, id, host.eventId)
    .run();
  if (changed.meta.changes === 0) return notFound();
  return new Response(null, { status: 204 });
}

export async function moveToAlbum(request: Request, env: Env, token: string, id: string): Promise<Response> {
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

async function photoInEvent(request: Request, env: Env, token: string, id: string): Promise<{ event: OpenEvent } | null> {
  const event = await findEvent(token, env);
  if (!event) return null;
  return (await canView(request, env, event, id)) ? { event } : null;
}

export async function listComments(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT id, guest_name, body, created_at FROM comments WHERE photo_id = ? ORDER BY id").bind(id).all();
  return Response.json({ comments: rows.results });
}

export async function addComment(request: Request, env: Env, token: string, id: string): Promise<Response> {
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

export async function deleteComment(request: Request, env: Env, token: string, id: string, commentId: string): Promise<Response> {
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

export async function deleteSelectedPhotos(request: Request, env: Env, token: string): Promise<Response> {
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

export async function deleteAllBy(request: Request, env: Env, token: string): Promise<Response> {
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

export async function deletePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const host = await eventHost(request, env, event);
  return deleteAllowed(env, event, host, guestId(request, token), id);
}

async function deleteAllowed(env: Env, event: OpenEvent, host: EventHost | null, gid: string | null, id: string): Promise<Response> {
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

export async function removePhoto(env: Env, event: EventRow, id: string): Promise<Response> {
  const [, , , , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(event.id, id),
    env.DB.prepare("DELETE FROM photo_reports WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(id, event.id),
  ]);
  if (deleted!.meta.changes === 0) return notFound();
  await env.PHOTOS.delete([`events/${event.id}/${id}/original`, `events/${event.id}/${id}/thumb`, `events/${event.id}/${id}/display`]);
  return new Response(null, { status: 204 });
}
