import { Hono } from "hono";
import { EVENT_BASE_PATH, type AppEnv, type ZipFiles } from "../../core/feature";
import { eventGate } from "../../core/access";
import { guestId, type EventRow } from "../../core/event";
import { takePreloadedPhoto, type OpenEvent } from "../../core/queries";
import { eventHost } from "../../core/host-session";
import { notFound } from "../../core/html";
import { EXTENSIONS, attachmentHeader, downloadName, slug } from "../../core/photos";
import { zipLength, zipStream, type ZipEntry } from "../../core/zip";
import { SELECTION_MAX } from "../event-page";
import { isRevealed, parseReveal, seesEveryone } from "../../core/reveal";
import { claimKnownPhoto, uploadPhoto } from "./upload";
import {
  findEventByDownloadToken,
  findPhotoAccess,
  getOriginalRange,
  getPhotoFile,
  headOriginal,
  listZipPhotos,
  originalSizes,
  readOriginal,
  type ZipViewer,
} from "./queries";

const NOINDEX = "noindex, noimageindex";

export const routes = new Hono<AppEnv>();

routes.post(`${EVENT_BASE_PATH}/photos`, eventGate(), (c) => uploadPhoto(c.req.raw, c.env, c.executionCtx, c.var.event));
routes.post(`${EVENT_BASE_PATH}/photos/known`, eventGate(), (c) => claimKnownPhoto(c.req.raw, c.env, c.var.event, c.var.emit));
routes.get(`${EVENT_BASE_PATH}/photos.zip`, eventGate(), (c) => {
  const ids = new URL(c.req.url).searchParams.get("ids");
  return downloadAll(c.req.raw, c.env, c.var.event, ids, c.var.zipFiles);
});
routes.get(`${EVENT_BASE_PATH}/photos/:id{[0-9a-f-]{36}}/:kind{thumb|display|original}`, eventGate(), (c) => {
  const download = new URL(c.req.url).searchParams.has("download");
  return photoFile(c.req.raw, c.env, c.var.event, c.req.param("id"), c.req.param("kind"), download);
});
routes.get("/download/:file{[0-9a-f]{32}\\.zip}", (c) => {
  // Hono also routes HEAD and percent-decoded paths here; they have always got 404.
  const isHead = c.req.method === "HEAD";
  const wasEncoded = c.req.path !== new URL(c.req.url).pathname;
  if (isHead || wasEncoded) return notFound();
  return downloadByToken(c.env, c.req.param("file").slice(0, 32));
});

export async function canView(request: Request, env: Env, event: OpenEvent, id: string): Promise<{ contentType: string } | null> {
  const gid = guestId(request, event.share_token);
  const preloaded = takePreloadedPhoto(env, id);
  const photo =
    preloaded !== undefined
      ? preloaded && { ...preloaded, reveal_mode: event.reveal_mode, reveal_at: event.reveal_at }
      : await findPhotoAccess(env, event.id, id, gid);
  if (!photo) return null;
  const allowed = { contentType: photo.content_type };
  const isPublic = photo.approved === 1 && photo.held === 0 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

async function downloadByToken(env: Env, token: string): Promise<Response> {
  const event = await findEventByDownloadToken(env, token);
  if (!event) return notFound();
  return zipResponse(env, event, null, { everyone: true, guestId: null });
}

async function downloadAll(request: Request, env: Env, event: OpenEvent, ids: string | null, zipFiles: ZipFiles[]): Promise<Response> {
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  const viewer = { everyone: await seesEveryone(request, env, event), guestId: guestId(request, event.share_token) };
  const host = await eventHost(request, env, event);
  const extras = host && selected === null ? (await Promise.all(zipFiles.map((files) => files(env, event)))).flat() : [];
  return zipResponse(env, event, selected, viewer, extras);
}

async function zipResponse(env: Env, event: EventRow, selected: string[] | null, viewer: ZipViewer, extras: ZipEntry[] = []): Promise<Response> {
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const photos = await listZipPhotos(env, event.id, viewer, selected);
  const sizes = await originalSizes(env, event.id);
  const entries = photos.map((p): ZipEntry => {
    const size = sizes.get(p.id);
    return {
      ...(size === undefined ? {} : { size }),
      name: `${slug(p.guest_name, "guest")}-${new Date(p.at).toISOString().replace(/[-:]/g, "").slice(0, 15)}-${p.id.slice(0, 8)}.${EXTENSIONS[p.content_type] ?? "jpg"}`,
      time: p.at,
      open: () => readOriginal(env, event.id, p.id),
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

type ByteRange = { offset: number; length: number };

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

async function photoFile(request: Request, env: Env, event: OpenEvent, id: string, kind: string, download: boolean): Promise<Response> {
  const timings = { db: 0, r2: 0 };
  const response = await photoFileTimed(request, env, event, id, kind, download, timings);
  response.headers.set("server-timing", `db;dur=${timings.db}, r2;dur=${timings.r2}`);
  return response;
}

async function photoFileTimed(
  request: Request,
  env: Env,
  event: OpenEvent,
  id: string,
  kind: string,
  download: boolean,
  timings: { db: number; r2: number },
): Promise<Response> {
  const dbStart = Date.now();
  const photo = await canView(request, env, event, id);
  timings.db = Date.now() - dbStart;
  if (!photo) return notFound();
  const rangeHeader = request.headers.get("range");
  if (kind === "original" && rangeHeader) {
    const headStart = Date.now();
    const head = await headOriginal(env, event.id, id);
    timings.r2 += Date.now() - headStart;
    if (!head) return notFound();
    const range = parseRange(rangeHeader, head.size);
    if (range === "unsatisfiable") {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}`, "accept-ranges": "bytes" } });
    }
    if (range) {
      const rangedStart = Date.now();
      const ranged = await getOriginalRange(env, event.id, id, range, request.headers);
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
  const displayObject = kind === "display" ? await getPhotoFile(env, event.id, id, "display", request.headers) : null;
  const object = displayObject ?? (await getPhotoFile(env, event.id, id, kind === "display" ? "original" : kind, request.headers));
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
