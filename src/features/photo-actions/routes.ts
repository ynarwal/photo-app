import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { takePreloadedPhoto, type OpenEvent } from "../../core/queries";
import { guestId, type EventRow } from "../../core/event";
import { guestIdSetCookie, signedGuestId } from "../../core/guest-id";
import { eventHost, actingName, type EventHost } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { SELECTION_MAX, viewablePhoto } from "../photo-files";
import {
  deleteAlbum,
  deleteComment,
  deletePhotoRow,
  leavePhoto,
  loadComments,
  loadLikers,
  loadPhotoIdsBy, loadPhotosLeft,
  saveAlbum,
  saveAlbumName,
  saveComment,
  saveCover,
  saveLike,
  savePhotoAlbum,
  saveReport,
  saveStar,
  type ClearFiles,
} from "./queries";

const PHOTO_ID_PATTERN = /^[0-9a-f-]{36}$/;
const ALBUM_NAME_MAX = 50;
export const COMMENT_MAX = 500;
const LIKE_LIMIT_MESSAGE = "You’ve liked a lot of photos in the last hour. Please wait a little and try again.";
const COMMENT_LIMIT_MESSAGE = "You’ve posted a lot of comments in the last hour. Please wait a little and try again.";

export const routes = new Hono<AppEnv>();

routes.post("/photos/delete", eventGate(), (c) => deleteSelectedPhotos(c.req.raw, c.env, c.var.event));
routes.post("/photos/delete-by", eventGate(), (c) => deleteAllBy(c.req.raw, c.env, c.var.event));
routes.post("/photos/:id{[0-9a-f-]{36}}/delete", eventGate(), (c) => deletePhoto(c.req.raw, c.env, c.executionCtx, c.var.event, c.req.param("id")));
routes.post("/albums", eventGate(), (c) => createAlbum(c.req.raw, c.env, c.var.event));
routes.post("/albums/:id{[0-9]+}/rename", eventGate(), (c) => renameAlbum(c.req.raw, c.env, c.var.event, Number(c.req.param("id"))));
routes.post("/albums/:id{[0-9]+}/delete", eventGate(), (c) => removeAlbum(c.req.raw, c.env, c.var.event, Number(c.req.param("id"))));
routes.get("/photos/:id{[0-9a-f-]{36}}/comments", eventGate(), (c) => listComments(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/photos/:id{[0-9a-f-]{36}}/comments", eventGate(), (c) => addComment(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/photos/:id{[0-9a-f-]{36}}/comments/:commentId{[0-9]+}/delete", eventGate(), (c) =>
  removeComment(c.req.raw, c.env, c.var.event, c.req.param("id"), Number(c.req.param("commentId"))),
);
routes.post("/photos/:id{[0-9a-f-]{36}}/star", eventGate(), (c) => starPhoto(c.req.raw, c.env, c.var.event, c.req.param("id"), true));
routes.delete("/photos/:id{[0-9a-f-]{36}}/star", eventGate(), (c) => starPhoto(c.req.raw, c.env, c.var.event, c.req.param("id"), false));
routes.post("/photos/:id{[0-9a-f-]{36}}/cover", eventGate(), (c) => coverPhoto(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/photos/:id{[0-9a-f-]{36}}/album", eventGate(), (c) => moveToAlbum(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/photos/:id{[0-9a-f-]{36}}/report", eventGate(), (c) => reportPhoto(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.get("/photos/:id{[0-9a-f-]{36}}/like", eventGate(), (c) => listLikers(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/photos/:id{[0-9a-f-]{36}}/like", eventGate(), (c) => likePhoto(c.req.raw, c.env, c.var.event, c.req.param("id"), true));
routes.delete("/photos/:id{[0-9a-f-]{36}}/like", eventGate(), (c) => likePhoto(c.req.raw, c.env, c.var.event, c.req.param("id"), false));

const noAlbumAccess = () => badRequest("Only the host can manage albums.", 403);

async function readAlbumName(request: Request): Promise<string | Response> {
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "name" in data ? data.name : null;
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return badRequest("Enter an album name.");
  if (name.length > ALBUM_NAME_MAX) return badRequest(`Album names must be ${ALBUM_NAME_MAX} characters or fewer.`);
  return name;
}

async function createAlbum(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return noAlbumAccess();
  const name = await readAlbumName(request);
  if (name instanceof Response) return name;
  const id = await saveAlbum(env, host.eventId, name);
  return Response.json({ id, name }, { status: 201 });
}

async function renameAlbum(request: Request, env: Env, event: OpenEvent, id: number): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return noAlbumAccess();
  const name = await readAlbumName(request);
  if (name instanceof Response) return name;
  const renamed = await saveAlbumName(env, host.eventId, id, name);
  return renamed ? Response.json({ id, name }) : notFound();
}

async function removeAlbum(request: Request, env: Env, event: OpenEvent, id: number): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return noAlbumAccess();
  const deleted = await deleteAlbum(env, host.eventId, id);
  return deleted ? new Response(null, { status: 204 }) : notFound();
}

const likesAreOff = () => badRequest("The host turned off likes for this event.", 403);
const commentsAreOff = () => badRequest("The host turned off comments for this event.", 403);

async function likePhoto(request: Request, env: Env, event: OpenEvent, photoId: string, liked: boolean): Promise<Response> {
  if (event.likes_enabled !== 1) return likesAreOff();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  const photo = await viewablePhoto(request, env, event, photoId);
  if (!photo) return notFound();
  const isHost = (await eventHost(request, env, event)) !== null;
  // Only a signed id counts as the guest's, so a script can't spread its likes across ids it made up.
  const existing = isHost ? guestId(request, event.share_token) : await signedGuestId(request, env, event);
  const id = existing ?? crypto.randomUUID();
  const count = await saveLike(env, photo, { id, name, isHost }, liked);
  if (count === null) return badRequest(LIKE_LIMIT_MESSAGE, 429);
  const response = Response.json({ liked, count });
  if (!existing) response.headers.append("set-cookie", await guestIdSetCookie(env, event, id));
  return response;
}

async function reportPhoto(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo) return notFound();
  const name = await actingName(request, env, event);
  const gid = guestId(request, event.share_token);
  if (!name || !gid) return badRequest("Enter your name first.", 403);
  const isReported = await saveReport(env, photo, gid);
  return isReported ? new Response(null, { status: 204 }) : badRequest("You can’t report your own photo.");
}

async function listLikers(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  if (event.likes_enabled !== 1) return likesAreOff();
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo) return notFound();
  const names = (await loadLikers(env, photo)).map((name) => name.trim().split(/\s+/)[0]!);
  return Response.json({ names });
}

async function starPhoto(request: Request, env: Env, event: OpenEvent, id: string, starred: boolean): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can highlight photos.", 403);
  const changed = await saveStar(env, host.eventId, id, starred ? Date.now() : null);
  if (!changed) return notFound();
  return Response.json({ starred });
}

async function coverPhoto(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can choose the cover photo.", 403);
  const changed = await saveCover(env, host.eventId, id);
  if (!changed) return notFound();
  return new Response(null, { status: 204 });
}

async function moveToAlbum(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can move photos between albums.", 403);
  const isInEvent = takePreloadedPhoto(env, id) !== null;
  if (!isInEvent) return notFound();
  const data: unknown = await request.json().catch(() => null);
  const album = data && typeof data === "object" && "album" in data ? data.album : undefined;
  const isAlbumId = typeof album === "number" && Number.isInteger(album);
  if (!isAlbumId && album !== null) return badRequest("Choose an album.");
  const albumId = isAlbumId ? album : null;
  const isMoved = await savePhotoAlbum(env, host.eventId, id, albumId);
  return isMoved ? Response.json({ album: albumId }) : notFound();
}

async function listComments(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  if (event.comments_enabled !== 1) return commentsAreOff();
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo) return notFound();
  return Response.json({ comments: await loadComments(env, photo) });
}

async function addComment(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  if (event.comments_enabled !== 1) return commentsAreOff();
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo) return notFound();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "body" in data ? data.body : null;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return badRequest("Write a comment first.");
  if (body.length > COMMENT_MAX) return badRequest(`Comments must be ${COMMENT_MAX} characters or fewer.`);
  const isHost = (await eventHost(request, env, event)) !== null;
  // The event page gives every guest a signed id, so a script can't dodge the hourly limit by making up new ones.
  const signedId = isHost ? null : await signedGuestId(request, env, event);
  if (!isHost && !signedId) return badRequest("Reload the page to comment.", 403);
  const createdAt = Date.now();
  const commentId = await saveComment(env, photo, { name, guestId: signedId }, body, createdAt);
  if (commentId === null) return badRequest(COMMENT_LIMIT_MESSAGE, 429);
  return Response.json({ id: commentId, guest_name: name, body, created_at: createdAt, by_host: isHost }, { status: 201 });
}

async function removeComment(request: Request, env: Env, event: OpenEvent, id: string, commentId: number): Promise<Response> {
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can delete comments.", 403);
  if (!(await deleteComment(env, photo, commentId))) return notFound();
  return new Response(null, { status: 204 });
}

async function deleteSelectedPhotos(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const body = await request.json().catch(() => null);
  const ids: unknown = body && typeof body === "object" ? (body as { ids?: unknown }).ids : null;
  const isValid = Array.isArray(ids) && ids.length > 0 && ids.length <= SELECTION_MAX && ids.every((id) => typeof id === "string" && PHOTO_ID_PATTERN.test(id));
  if (!isValid) return badRequest(`Select between 1 and ${SELECTION_MAX} photos.`);
  const host = await eventHost(request, env, event);
  const gid = guestId(request, event.share_token);

  const selected = [...new Set(ids as string[])];
  const areDeleted = await Promise.all(selected.map((id) => isDeletedWithFiles(id, deleteAllowed(env, event, host, gid, id))));
  const deleted = selected.filter((_, i) => areDeleted[i]);
  const others = selected.filter((id) => !deleted.includes(id));
  const left = await loadPhotosLeft(env, event.id, others);
  const gone = others.filter((id) => !left.has(id));
  return Response.json({ deleted, gone: gone.length > 0 ? gone : undefined });
}

// One photo that fails never stops the others.
async function isDeletedWithFiles(id: string, deleting: Promise<Deletion>): Promise<boolean> {
  try {
    const { response, clearFiles } = await deleting;
    await clearFiles?.();
    return response.status === 204;
  } catch (error) {
    logDeleteFailure(id, error);
    return false;
  }
}

function logDeleteFailure(id: string, error: unknown): void {
  console.error(`deleting photo ${id} failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

async function deleteAllBy(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can delete a guest’s photos.", 403);
  const body = await request.json().catch(() => null);
  const name = body && typeof body === "object" ? (body as { name?: unknown }).name : null;
  if (typeof name !== "string" || name === "") return badRequest("Say whose photos to delete.");

  const ids = await loadPhotoIdsBy(env, host.eventId, name);
  await Promise.all(ids.map((id) => isDeletedWithFiles(id, deleteAsHost(env, event.id, id))));
  const left = (await loadPhotosLeft(env, host.eventId, ids)).size;
  return Response.json({ deleted: ids.length - left, left: left > 0 ? left : undefined });
}

async function deletePhoto(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent, id: string): Promise<Response> {
  const host = await eventHost(request, env, event);
  return answerThenClear(ctx, id, await deleteAllowed(env, event, host, guestId(request, event.share_token), id));
}

type Deletion = { response: Response; clearFiles: ClearFiles | null };

async function deleteAllowed(env: Env, event: OpenEvent, host: EventHost | null, gid: string | null, id: string): Promise<Deletion> {
  if (host) return deleteAsHost(env, event.id, id);
  const left = gid ? await leavePhoto(env, event.id, id, gid) : null;
  if (!left || left.kind === "not-theirs") return { response: badRequest("Only the host or the uploader can delete a photo.", 403), clearFiles: null };
  return { response: new Response(null, { status: 204 }), clearFiles: left.kind === "deleted" ? left.clearFiles : null };
}

async function deleteAsHost(env: Env, eventId: number, id: string): Promise<Deletion> {
  const deleted = await deletePhotoRow(env, eventId, id);
  if (!deleted) return { response: notFound(), clearFiles: null };
  return { response: new Response(null, { status: 204 }), clearFiles: deleted.clearFiles };
}

// When storage fails, the photo has already left the event and its files go tonight, so there is nothing to try again.
function answerThenClear(ctx: Pick<ExecutionContext, "waitUntil">, id: string, { response, clearFiles }: Deletion): Response {
  if (clearFiles) ctx.waitUntil(clearFiles().catch((error: unknown) => logDeleteFailure(id, error)));
  return response;
}

export async function removePhoto(env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: EventRow, id: string): Promise<Response> {
  return answerThenClear(ctx, id, await deleteAsHost(env, event.id, id));
}
