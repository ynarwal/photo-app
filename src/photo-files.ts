import { zipLength, zipStream, type ZipEntry } from "./core/zip";
import { SELECTION_MAX } from "./features/event-page";
import { guestId, EVENT_COLUMNS, EVENT_LIVE, type EventRow } from "./core/event";
import { findEvent, takePreloadedPhoto, type OpenEvent, type PreloadedPhoto } from "./core/queries";
import { eventHost } from "./core/host-session";
import { notFound } from "./core/html";
import type { ZipFiles } from "./core/feature";
import { isRevealed, parseReveal, seesEveryone, type RevealColumns } from "./reveal";
import { EXTENSIONS, attachmentHeader, downloadName, slug } from "./core/photos";

export const PHOTO_FILE_PATH_PATTERN = /^\/e\/([^/]+)\/photos\/([0-9a-f-]{36})\/(thumb|display|original)$/;
export const ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/photos\.zip$/;
export const DOWNLOAD_PATH_PATTERN = /^\/download\/([0-9a-f]{32})\.zip$/;

const NOINDEX = "noindex, noimageindex";

export async function canView(request: Request, env: Env, event: OpenEvent, id: string): Promise<{ contentType: string } | null> {
  const gid = guestId(request, event.share_token);
  const preloaded = takePreloadedPhoto(env, id);
  const photo =
    preloaded !== undefined
      ? preloaded && { ...preloaded, reveal_mode: event.reveal_mode, reveal_at: event.reveal_at }
      : await env.DB.prepare(
          "SELECT photos.approved, photos.held, photos.guest_id, photos.content_type, events.reveal_mode, events.reveal_at, EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3) AS is_co_uploader FROM photos JOIN events ON events.id = photos.event_id WHERE photos.id = ?1 AND photos.event_id = ?2",
        )
          .bind(id, event.id, gid)
          .first<PreloadedPhoto & RevealColumns>();
  if (!photo) return null;
  const allowed = { contentType: photo.content_type };
  const isPublic = photo.approved === 1 && photo.held === 0 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

export async function downloadByToken(env: Env, token: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE download_token = ? AND ${EVENT_LIVE}`)
    .bind(token, Date.now())
    .first<EventRow>();
  if (!event) return notFound();
  return zipResponse(env, event, null, { everyone: true, guestId: null });
}

export async function downloadAll(request: Request, env: Env, token: string, ids: string | null, zipFiles: ZipFiles[]): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  const viewer = { everyone: await seesEveryone(request, env, event), guestId: guestId(request, token) };
  const host = await eventHost(request, env, event);
  const extras = host && selected === null ? (await Promise.all(zipFiles.map((files) => files(env, event)))).flat() : [];
  return zipResponse(env, event, selected, viewer, extras);
}

async function originalSizes(env: Env, eventId: number): Promise<Map<string, number>> {
  const prefix = `events/${eventId}/`;
  const sizes = new Map<string, number>();
  let page: R2Objects | null = null;
  do {
    page = await env.PHOTOS.list(page?.truncated ? { prefix, cursor: page.cursor } : { prefix });
    for (const object of page.objects) {
      const [id, kind] = object.key.slice(prefix.length).split("/");
      if (kind === "original" && id) sizes.set(id, object.size);
    }
  } while (page.truncated);
  return sizes;
}

async function zipResponse(env: Env, event: EventRow, selected: string[] | null, viewer: { everyone: boolean; guestId: string | null }, extras: ZipEntry[] = []): Promise<Response> {
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const filter = selected ? ` AND id IN (${selected.map(() => "?").join(",")})` : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, COALESCE(taken_at, created_at) AS at FROM photos WHERE event_id = ? AND approved = 1 AND ((? = 1 AND held = 0) OR guest_id = ? OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?))${filter} ORDER BY created_at, rowid`,
  )
    .bind(event.id, viewer.everyone ? 1 : 0, viewer.guestId, viewer.guestId, ...(selected ?? []))
    .all<{ id: string; guest_name: string; content_type: string; at: number }>();
  const sizes = await originalSizes(env, event.id);
  const entries = photos.results.map((p): ZipEntry => {
    const size = sizes.get(p.id);
    return {
      ...(size === undefined ? {} : { size }),
      name: `${slug(p.guest_name, "guest")}-${new Date(p.at).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${p.id.slice(0, 8)}.${EXTENSIONS[p.content_type] ?? "jpg"}`,
      time: p.at,
      open: async () => (await env.PHOTOS.get(`events/${event.id}/${p.id}/original`))?.body ?? null,
    };
  });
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

export async function photoFile(request: Request, env: Env, token: string, id: string, kind: string, download: boolean): Promise<Response> {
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
