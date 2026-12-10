import { Hono } from "hono";
import { ICON_180_BASE64, ICON_512_BASE64 } from "./icons";
import { zipStream } from "./zip";
import { landingPage } from "./pages/landing";
import { HOST_MANIFEST_PATH, createEvent, hostHome, hostRoute, newEventForm, removePhoto } from "./host";
import { COMMENT_MAX, EVENT_PATH_PATTERN, PHOTO_MAX_BYTES, SELECTION_MAX, guestEvent } from "./event-page";
import { SLIDESHOW_PATH_PATTERN, slideshowRoute } from "./slideshow";
import { loginPage, logout, sendLoginEmail, sessionEmail, verifyLogin } from "./auth";
import { APP_NAME, THEME_DARK, badRequest, html, notFound } from "./html";
import {
  accessRoute,
  actingName,
  findEvent,
  guestId,
  guestIdSetCookie,
} from "./access";
import {
  DIGEST_PATH_PATTERN,
  EXTEND_PATH_PATTERN,
  UNSUBSCRIBE_PATH_PATTERN,
  extendEvent,
  runDigests,
  runExpiry,
  subscribeDigest,
  unsubscribeDigest,
  type EventRow,
} from "./expiry";

export { formatEventDate } from "./html";
export { eventStats } from "./host";
export { expirySheet, formatExpiry, runDigests, runExpiry } from "./expiry";

const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
const PHOTO_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/delete$/;
const ALBUM_NAME_MAX = 50;
const ALBUMS_PATH_PATTERN = /^\/e\/([^/]+)\/albums(?:\/(\d+)\/(rename|delete))?$/;
const COMMENTS_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments$/;
const COMMENT_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/comments\/(\d+)\/delete$/;
const STAR_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/star$/;
const LIKE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/like$/;
const PHOTO_FILE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/(thumb|original)$/;
const ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/photos\.zip$/;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]);


const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
const ICON_PATHS: Record<string, { type: string; body: () => BodyInit }> = {
  "/icon.svg": { type: "image/svg+xml", body: () => ICON_SVG },
  "/icon-180.png": { type: "image/png", body: () => base64Bytes(ICON_180_BASE64) },
  "/icon-512.png": { type: "image/png", body: () => base64Bytes(ICON_512_BASE64) },
};

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

function manifestResponse(name: string, startUrl: string, scope: string): Response {
  const manifest = {
    name,
    short_name: name,
    display: "standalone",
    start_url: startUrl,
    scope,
    theme_color: THEME_DARK,
    background_color: THEME_DARK,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json" } });
}

async function eventManifest(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path);
}

async function uploadPhoto(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);

  const form = await request.formData();
  const original = form.get("original");
  const thumb = form.get("thumb");
  if (!(original instanceof File) || !(thumb instanceof File)) return badRequest("Missing photo.");
  if (!IMAGE_TYPES.has(original.type) || thumb.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);

  const albumField = String(form.get("album") ?? "");
  let albumId: number | null = null;
  if (albumField) {
    const album = await env.DB.prepare("SELECT id FROM albums WHERE id = ? AND event_id = ?")
      .bind(Number(albumField), event.id)
      .first<{ id: number }>();
    if (!album) return badRequest("Unknown album.");
    albumId = album.id;
  }

  const approval = await env.DB.prepare("SELECT approval_required AS required FROM events WHERE id = ?").bind(event.id).first<{ required: number }>();
  const pending = approval?.required === 1 && (await sessionEmail(request, env)) !== event.host_email;
  const existingGuestId = guestId(request, token);
  const gid = existingGuestId ?? crypto.randomUUID();
  const id = crypto.randomUUID();
  const originalKey = `events/${event.id}/${id}/original`;
  const thumbKey = `events/${event.id}/${id}/thumb`;
  try {
    await env.PHOTOS.put(originalKey, original.stream(), { httpMetadata: { contentType: original.type } });
    await env.PHOTOS.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } });
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, event.id, name, original.type, Date.now(), albumId, gid, pending ? 0 : 1)
      .run();
  } catch (err) {
    await env.PHOTOS.delete([originalKey, thumbKey]);
    throw err;
  }
  const created = Response.json({ id, pending }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", guestIdSetCookie(token, gid));
  return created;
}

async function manageAlbums(request: Request, env: Env, token: string, id: string | undefined, action: string | undefined): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if ((await sessionEmail(request, env)) !== event.host_email) return badRequest("Only the host can manage albums.", 403);
  if (action === "delete") {
    const [, deleted] = await env.DB.batch([
      env.DB.prepare("UPDATE photos SET album_id = NULL WHERE album_id = ? AND event_id = ?").bind(Number(id), event.id),
      env.DB.prepare("DELETE FROM albums WHERE id = ? AND event_id = ?").bind(Number(id), event.id),
    ]);
    return deleted!.meta.changes === 0 ? notFound() : new Response(null, { status: 204 });
  }
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "name" in data ? data.name : null;
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return badRequest("Enter an album name.");
  if (name.length > ALBUM_NAME_MAX) return badRequest(`Album names must be ${ALBUM_NAME_MAX} characters or fewer.`);
  if (action === "rename") {
    const renamed = await env.DB.prepare("UPDATE albums SET name = ? WHERE id = ? AND event_id = ?").bind(name, Number(id), event.id).run();
    return renamed.meta.changes === 0 ? notFound() : Response.json({ id: Number(id), name });
  }
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(event.id, name, Date.now())
    .first<{ id: number }>();
  return Response.json({ id: row!.id, name }, { status: 201 });
}

async function canView(request: Request, env: Env, event: EventRow, id: string): Promise<boolean> {
  const photo = await env.DB.prepare("SELECT approved, guest_id FROM photos WHERE id = ? AND event_id = ?")
    .bind(id, event.id)
    .first<{ approved: number; guest_id: string | null }>();
  if (!photo) return false;
  if (photo.approved === 1) return true;
  const gid = guestId(request, event.share_token);
  if (gid && gid === photo.guest_id) return true;
  return (await sessionEmail(request, env)) === event.host_email;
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

async function starPhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if ((await sessionEmail(request, env)) !== event.host_email) return badRequest("Only the host can highlight photos.", 403);
  const starred = request.method === "POST";
  const changed = await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ? AND event_id = ?")
    .bind(starred ? Date.now() : null, id, event.id)
    .run();
  if (changed.meta.changes === 0) return notFound();
  return Response.json({ starred });
}

async function photoInEvent(request: Request, env: Env, token: string, id: string): Promise<{ event: EventRow } | null> {
  const event = await findEvent(token, env);
  if (!event) return null;
  return (await canView(request, env, event, id)) ? { event } : null;
}

async function listComments(request: Request, env: Env, token: string, id: string): Promise<Response> {
  if (!(await photoInEvent(request, env, token, id))) return notFound();
  const rows = await env.DB.prepare("SELECT id, guest_name, body FROM comments WHERE photo_id = ? ORDER BY id").bind(id).all();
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
  const row = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(id, name, body, Date.now())
    .first<{ id: number }>();
  return Response.json({ id: row!.id, guest_name: name, body }, { status: 201 });
}

async function deleteComment(request: Request, env: Env, token: string, id: string, commentId: string): Promise<Response> {
  const found = await photoInEvent(request, env, token, id);
  if (!found) return notFound();
  const email = await sessionEmail(request, env);
  if (email !== found.event.host_email) return badRequest("Only the host can delete comments.", 403);
  const deleted = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND photo_id = ?").bind(Number(commentId), id).run();
  if (deleted.meta.changes === 0) return notFound();
  return new Response(null, { status: 204 });
}

async function deletePhoto(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const email = await sessionEmail(request, env);
  if (email !== event.host_email) {
    const gid = guestId(request, token);
    const own = gid && (await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND guest_id = ?").bind(id, event.id, gid).first());
    if (!own) return badRequest("Only the host or the uploader can delete a photo.", 403);
  }
  return removePhoto(env, event, id);
}

function slug(text: string, fallback: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || fallback;
}


async function downloadAll(env: Env, token: string, ids: string | null): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const filter = selected ? ` AND id IN (${selected.map(() => "?").join(",")})` : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, created_at FROM photos WHERE event_id = ? AND approved = 1${filter} ORDER BY created_at, rowid`,
  )
    .bind(event.id, ...(selected ?? []))
    .all<{ id: string; guest_name: string; content_type: string; created_at: number }>();
  const entries = photos.results.map((p) => ({
    name: `${slug(p.guest_name, "guest")}-${new Date(p.created_at).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${p.id.slice(0, 8)}.${EXTENSIONS[p.content_type] ?? "jpg"}`,
    time: p.created_at,
    open: async () => (await env.PHOTOS.get(`events/${event.id}/${p.id}/original`))?.body ?? null,
  }));
  return new Response(zipStream(entries), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slug(event.name, "event")}.zip"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif" };

function downloadName(eventName: string, id: string, contentType: string): string {
  const slug = eventName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "photo";
  return `${slug}-${id.slice(0, 8)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}

async function photoFile(request: Request, env: Env, token: string, id: string, kind: string, download: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!(await canView(request, env, event, id))) return notFound();
  const photo = await env.DB.prepare("SELECT content_type FROM photos WHERE id = ?")
    .bind(id)
    .first<{ content_type: string }>();
  if (!photo) return notFound();
  const object = await env.PHOTOS.get(`events/${event.id}/${id}/${kind}`);
  if (!object) return notFound();
  const disposition: Record<string, string> =
    download && kind === "original"
      ? { "content-disposition": `attachment; filename="${downloadName(event.name, id, photo.content_type)}"` }
      : {};
  return new Response(object.body, {
    headers: {
      ...disposition,
      "content-type": kind === "thumb" ? "image/jpeg" : photo.content_type,
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

async function setGuestFaces(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(event.id).first();
  if (!enabled) return notFound();
  const gid = guestId(request, token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(event.id, gid, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(event.id, gid);
  await statement.run();
  return new Response(null, { status: 204 });
}

async function legacyFetch(request: Request, env: Env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    const iconRoute = request.method === "GET" ? ICON_PATHS[new URL(request.url).pathname] : undefined;
    if (iconRoute) return new Response(iconRoute.body(), { headers: { "content-type": iconRoute.type, "cache-control": "public, max-age=86400" } });
    if (route === `GET ${HOST_MANIFEST_PATH}`) return manifestResponse(APP_NAME, "/host", "/");
    const eventManifestMatch = EVENT_MANIFEST_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (eventManifestMatch && request.method === "GET") return eventManifest(env, eventManifestMatch[1]!);
    const hostResponse = await hostRoute(request, env);
    if (hostResponse) return hostResponse;
    const extendMatch =EXTEND_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (extendMatch && request.method === "POST") return extendEvent(request, env, extendMatch[1]!);
    const url = new URL(request.url);
    const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(url.pathname);
    if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);
    const blocked = await accessRoute(request, env, url.pathname);
    if (blocked) return blocked;
    const deleteMatch = PHOTO_DELETE_PATH_PATTERN.exec(url.pathname);
    if (deleteMatch) {
      return request.method === "POST" ? deletePhoto(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
    }
    const guestFacesMatch = GUEST_FACES_PATH_PATTERN.exec(url.pathname);
    if (guestFacesMatch) return setGuestFaces(request, env, guestFacesMatch[1]!);
    const digestMatch = DIGEST_PATH_PATTERN.exec(url.pathname);
    if (digestMatch) {
      const token = digestMatch[1]!;
      return subscribeDigest(request, env, await findEvent(token, env), guestId(request, token));
    }
    const albumsMatch = ALBUMS_PATH_PATTERN.exec(url.pathname);
    if (albumsMatch) return manageAlbums(request, env, albumsMatch[1]!, albumsMatch[2], albumsMatch[3]);
    const commentsMatch = COMMENTS_PATH_PATTERN.exec(url.pathname);
    if (commentsMatch) {
      const [, t, id] = commentsMatch;
      if (request.method === "GET") return listComments(request, env, t!, id!);
      return request.method === "POST" ? addComment(request, env, t!, id!) : notFound();
    }
    const commentDeleteMatch = COMMENT_DELETE_PATH_PATTERN.exec(url.pathname);
    if (commentDeleteMatch) {
      const [, t, id, cid] = commentDeleteMatch;
      return request.method === "POST" ? deleteComment(request, env, t!, id!, cid!) : notFound();
    }
    const starMatch = STAR_PATH_PATTERN.exec(url.pathname);
    if (starMatch) {
      const allowed = request.method === "POST" || request.method === "DELETE";
      return allowed ? starPhoto(request, env, starMatch[1]!, starMatch[2]!) : notFound();
    }
    const likeMatch = LIKE_PATH_PATTERN.exec(url.pathname);
    if (likeMatch) {
      const allowed = request.method === "POST" || request.method === "DELETE";
      return allowed ? likePhoto(request, env, likeMatch[1]!, likeMatch[2]!) : notFound();
    }
    const slideshowMatch = SLIDESHOW_PATH_PATTERN.exec(url.pathname);
    if (slideshowMatch) return slideshowRoute(request, env, slideshowMatch);
    const zipMatch = ZIP_PATH_PATTERN.exec(url.pathname);
    if (zipMatch) return request.method === "GET" ? downloadAll(env, zipMatch[1]!, url.searchParams.get("ids")) : notFound();
    const fileMatch = PHOTO_FILE_PATH_PATTERN.exec(url.pathname);
    if (fileMatch) {
      const download = url.searchParams.has("download");
      return request.method === "GET" ? photoFile(request, env, fileMatch[1]!, fileMatch[2]!, fileMatch[3]!, download) : notFound();
    }
    const match = EVENT_PATH_PATTERN.exec(url.pathname);
    if (match) {
      if (match[2] === "/photos") {
        return request.method === "POST" ? uploadPhoto(request, env, match[1]!) : notFound();
      }
      const isNameSubmit = match[2] !== undefined;
      if (request.method === (isNameSubmit ? "POST" : "GET")) {
        return guestEvent(request, env, match[1]!, isNameSubmit);
      }
    }
    return html(landingPage((await sessionEmail(request, env)) !== null));
}

const app = new Hono<{ Bindings: Env }>();

app.get("/health", () => Response.json({ status: "ok" }));
app.get("/login", () => loginPage());
app.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
app.get("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
app.get("/host", (c) => hostHome(c.req.raw, c.env));
app.get("/host/new", (c) => newEventForm(c.req.raw, c.env));
app.post("/host", (c) => createEvent(c.req.raw, c.env));
app.post("/logout", (c) => logout(c.req.raw, c.env));
app.all("*", (c) => legacyFetch(c.req.raw, c.env));

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExpiry(env).then(() => runDigests(env)));
  },
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
