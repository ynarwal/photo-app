import { Hono } from "hono";
import { EVENT_BASE_PATH, type AppEnv, type ZipFiles } from "../../core/feature";
import { eventGate, paidOnly } from "../../core/access";
import { guestId, keepGuestName, type EventRow } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { eventHost } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { EXTENSIONS, attachmentHeader, downloadName, slug } from "../../core/photos";
import { zipLength, zipStream, type ZipEntry } from "../../core/zip";
import { seesEveryone } from "../../core/reveal";
import { playClip } from "./clips/play";
import { finishClip, receivePart, startClip } from "./clips/upload";
import { finishDirectUpload, startDirectUpload } from "./direct-upload";
import { directStorage, readLink } from "./presign";
import { claimKnownPhoto, uploadPhoto } from "./upload";
import {
  findEventToDownload,
  getOriginalRange,
  getPhotoFile,
  headOriginal,
  listZipPhotos,
  photoKeys,
  readOriginal,
  viewablePhoto,
  type ZipPhoto,
} from "./queries";
import type { ZipViewer } from "./zip-link";
import { allOriginalSizes, findZipLink, originalSizes, saveZipLink } from "./zip-links/queries";

const NOINDEX = "noindex, noimageindex";
export const SELECTION_MAX = 50;
// Far more photos than one person is in at any real event, while keeping one request's list bounded.
export const FOUND_MAX = 10_000;
const ZIP_LINK_LIFETIME_MS = 10 * 60 * 1000;

export const routes = new Hono<AppEnv>();

routes.post(`${EVENT_BASE_PATH}/photos`, eventGate(), (c) => uploadPhoto(c.req.raw, c.env, c.executionCtx, c.var.event));
routes.post(`${EVENT_BASE_PATH}/photos/known`, eventGate(), async (c) => keepGuestName(c.req.raw, await claimKnownPhoto(c.req.raw, c.env, c.var.event, c.var.emit)));
routes.post(`${EVENT_BASE_PATH}/photos/direct`, eventGate(), (c) => startDirectUpload(c.req.raw, c.env, c.var.event, () => c.req.formData()));
routes.post(`${EVENT_BASE_PATH}/photos/direct/:id{[0-9a-f-]{36}}`, eventGate(), (c) => finishDirectUpload(c.req.raw, c.env, c.executionCtx, c.var.event, c.req.param("id")));
const clipsArePaid = paidOnly(() => badRequest("Videos can’t be added to this event, only photos.", 403));
routes.post(`${EVENT_BASE_PATH}/clips`, eventGate(), clipsArePaid, (c) => startClip(c.req.raw, c.env, c.var.event, () => c.req.formData()));
routes.put(`${EVENT_BASE_PATH}/clips/:id{[0-9a-f-]{36}}/:file{original|clip}/:part{[0-9]+}`, eventGate(), (c) => {
  const file = c.req.param("file") === "clip" ? "clip" : "original";
  return receivePart(c.req.raw, c.env, c.var.event, c.req.param("id"), file, Number(c.req.param("part")));
});
routes.post(`${EVENT_BASE_PATH}/clips/:id{[0-9a-f-]{36}}`, eventGate(), (c) => finishClip(c.req.raw, c.env, c.executionCtx, c.var.event, c.req.param("id"), () => c.req.json()));
routes.get(`${EVENT_BASE_PATH}/photos/:id{[0-9a-f-]{36}}/clip`, eventGate(), (c) => playClip(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.get(`${EVENT_BASE_PATH}/photos.zip`, eventGate(), (c) => {
  const ids = new URL(c.req.url).searchParams.get("ids");
  return downloadAll(c.req.raw, c.env, c.var.event, ids, c.var.zipFiles);
});
// The found photos can be far more than fit in a link, so they come in a form.
routes.post(`${EVENT_BASE_PATH}/photos.zip`, eventGate(), async (c) => {
  const form = await c.req.raw.formData().catch(() => null);
  const ids = form?.get("ids");
  const selected = typeof ids === "string" ? [...new Set(ids.split(",").filter(Boolean))] : [];
  if (selected.length === 0 || selected.length > FOUND_MAX) {
    return new Response(`Choose between 1 and ${FOUND_MAX} photos.`, { status: 400 });
  }
  const viewer = { everyone: await seesEveryone(c.req.raw, c.env, c.var.event), guestId: guestId(c.req.raw, c.var.event.share_token) };
  return zipResponse(c.env, c.var.event, selected, viewer);
});
// An iPhone's Home Screen app gets stuck on a zip served under the event link, so it opens one of these links instead.
// Cookies don't reach that address, so what the viewer may see is saved with the link.
routes.post(`${EVENT_BASE_PATH}/zip-link`, eventGate(), async (c) => {
  const form = await c.req.raw.formData().catch(() => null);
  const ids = form?.get("ids");
  const photoIds = typeof ids === "string" ? [...new Set(ids.split(",").filter(Boolean))] : null;
  if (photoIds && (photoIds.length === 0 || photoIds.length > FOUND_MAX)) {
    return new Response(`Choose between 1 and ${FOUND_MAX} photos.`, { status: 400 });
  }
  const event = c.var.event;
  const viewer = { everyone: await seesEveryone(c.req.raw, c.env, event), guestId: guestId(c.req.raw, event.share_token) };
  const isHost = Boolean(await eventHost(c.req.raw, c.env, event));
  const token = await saveZipLink(c.env, event.id, { viewer, isHost, photoIds }, Date.now() + ZIP_LINK_LIFETIME_MS);
  return new Response(`/download/${token}.zip`, { headers: { "cache-control": "no-store" } });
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
  return downloadByToken(c.env, c.req.param("file").slice(0, 32), c.var.zipFiles);
});

async function downloadByToken(env: Env, token: string, zipFiles: ZipFiles[]): Promise<Response> {
  const link = await findZipLink(env, token);
  const event = await findEventToDownload(env, token, link?.eventId ?? null);
  if (!event) return notFound();
  if (!link) return zipResponse(env, event, null, { everyone: true, guestId: null });
  const extras = link.isHost && link.photoIds === null ? await otherFiles(env, event, zipFiles) : [];
  return zipResponse(env, event, link.photoIds, link.viewer, extras);
}

async function otherFiles(env: Env, event: EventRow, zipFiles: ZipFiles[]): Promise<ZipEntry[]> {
  return (await Promise.all(zipFiles.map((files) => files(env, event)))).flat();
}

async function downloadAll(request: Request, env: Env, event: OpenEvent, ids: string | null, zipFiles: ZipFiles[]): Promise<Response> {
  const selected = ids === null ? null : [...new Set(ids.split(",").filter(Boolean))];
  const viewer = { everyone: await seesEveryone(request, env, event), guestId: guestId(request, event.share_token) };
  if (selected && (selected.length === 0 || selected.length > SELECTION_MAX)) {
    return new Response(`Select between 1 and ${SELECTION_MAX} photos.`, { status: 400 });
  }
  const host = await eventHost(request, env, event);
  const extras = host && selected === null ? await otherFiles(env, event, zipFiles) : [];
  return zipResponse(env, event, selected, viewer, extras);
}

type ZipContents = { photos: ZipPhoto[]; sizes: Map<string, number> };

// Every file's size is needed, so storage lists them while the database lists the photos.
async function wholeEvent(env: Env, eventId: number, viewer: ZipViewer): Promise<ZipContents> {
  const [photos, sizes] = await Promise.all([listZipPhotos(env, eventId, viewer, null), allOriginalSizes(env, eventId)]);
  return { photos, sizes };
}

async function selection(env: Env, eventId: number, viewer: ZipViewer, ids: string[]): Promise<ZipContents> {
  const photos = await listZipPhotos(env, eventId, viewer, ids);
  return { photos, sizes: await originalSizes(env, eventId, photos.map((p) => p.id)) };
}

async function zipResponse(env: Env, event: EventRow, selected: string[] | null, viewer: ZipViewer, extras: ZipEntry[] = []): Promise<Response> {
  const { photos, sizes } = selected === null ? await wholeEvent(env, event.id, viewer) : await selection(env, event.id, viewer, selected);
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
  const photo = await viewablePhoto(request, env, event, id);
  timings.db = Date.now() - dbStart;
  if (!photo) return notFound();
  const isOriginalStillArriving = kind === "original" && photo.awaitingOriginal;
  if (isOriginalStillArriving) {
    return new Response("Full size still arriving.", {
      status: 409,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": NOINDEX },
    });
  }
  const wantsLink = kind === "original" && new URL(request.url).searchParams.has("direct");
  const storage = wantsLink ? directStorage(env) : null;
  if (storage) {
    const location = await readLink(storage, photoKeys(photo.eventId, photo.id).original);
    return new Response(null, { status: 302, headers: { location, "cache-control": "private, no-store", "x-robots-tag": NOINDEX } });
  }
  const rangeHeader = request.headers.get("range");
  if (kind === "original" && rangeHeader) {
    const headStart = Date.now();
    const head = await headOriginal(env, photo);
    timings.r2 += Date.now() - headStart;
    if (!head) return notFound();
    const range = parseRange(rangeHeader, head.size);
    if (range === "unsatisfiable") {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}`, "accept-ranges": "bytes" } });
    }
    if (range) {
      const rangedStart = Date.now();
      const ranged = await getOriginalRange(env, photo, range, request.headers);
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
  const displayObject = kind === "display" ? await getPhotoFile(env, photo, "display", request.headers) : null;
  const object = displayObject ?? (await getPhotoFile(env, photo, kind === "display" ? "original" : kind, request.headers));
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
