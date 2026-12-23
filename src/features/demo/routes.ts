import { Hono } from "hono";
import { getCookie } from "../../core/event";
import type { AppEnv, EventPageParts } from "../../core/feature";
import { sessionEmail } from "../../core/host-session";
import { SHARE_ORIGIN, notFound, qrSvg } from "../../core/html";
import { parseSort, parseTab, partsCss } from "../event-page";
import { COMMENT_MAX } from "../photo-actions";
import { slideshowDocument } from "../slideshow";
import { zipStream } from "../../core/zip";
import { WRAPPERS } from "../../core/layout";
import { findUploadedSample, type PhotoKind } from "./queries";
import { SAMPLES, SAMPLE_KINDS, parseSampleKind, type SampleKind, type SamplePhoto } from "./sample-kinds";
import { samplePhotoSvg } from "./sample-photos";
import { DEMO_GUEST, REACTIONS, demoDocument, demoFragment, demoPath, sampleToken } from "./views";

const DEMO_PATH_PREFIX = "/e/demo";
const KIND_PATTERN = new RegExp(`^/(${SAMPLE_KINDS.filter((kind) => kind !== "wedding").join("|")})(?=/)`);
const PHOTO_ACTION_PATTERN = /^\/photos\/([0-9a-f-]{36})\/(thumb|display|original|like|comments)$/;
const SAMPLE_PHOTOS_PATTERN = /^\/sample-photos\/(real|drawn)$/;
const SAMPLE_PHOTOS_COOKIE = "sample_photos";
const SAMPLE_PHOTOS_COOKIE_TTL_S = 90 * 24 * 60 * 60;
const SVG_HEADERS = {
  "content-type": "image/svg+xml",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=86400",
};

export const routes = new Hono<AppEnv>();

routes.get("/demo", (c) => demoPage(c.req.raw, c.env, c.var.eventPageParts));
routes.all(`${DEMO_PATH_PREFIX}/*`, (c) => demoRoute(c.req.raw, c.env));

async function demoPage(request: Request, env: Env, parts: EventPageParts[]): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const kind = parseSampleKind(params.get("kind"));
  const sort = parseSort(params.get("sort"), REACTIONS);
  const by = SAMPLES[kind].photos.find((p) => p.guest === params.get("by"))?.guest ?? "";
  const mine = params.get("mine") === "1";
  const isFragment = params.get("fragment") === "1";
  if (isFragment) return demoFragment(kind, { sort, by, mine, tab: parseTab(params) });
  const isSignedIn = (await sessionEmail(request, env)) !== null;
  // Like a real event, the whole page opens on every album; its script asks for a tab's photos.
  return demoDocument({ kind, view: { sort, by, mine, tab: null }, isSignedIn, css: partsCss(parts) });
}

// Uploaded sample photos are on trial: only a browser that opened /e/demo/sample-photos/real sees them.
function seesRealPhotos(request: Request): boolean {
  return getCookie(request, SAMPLE_PHOTOS_COOKIE) === "real";
}

function chooseSamplePhotos(choice: string): Response {
  const maxAge = choice === "real" ? SAMPLE_PHOTOS_COOKIE_TTL_S : 0;
  return new Response(null, {
    status: 303,
    headers: {
      location: "/",
      "set-cookie": `${SAMPLE_PHOTOS_COOKIE}=${choice}; Path=${DEMO_PATH_PREFIX}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`,
      "clear-site-data": '"cache"',
      "cache-control": "no-store",
    },
  });
}

async function photoFile(request: Request, env: Env, photo: SamplePhoto, kind: PhotoKind, download: boolean): Promise<Response> {
  const real = seesRealPhotos(request) ? await findUploadedSample(env, request, photo.id, kind) : null;
  if (real) {
    const headers: Record<string, string> = {
      "content-type": "image/jpeg",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=86400",
      etag: real.httpEtag,
    };
    if (download) headers["content-disposition"] = `attachment; filename="sample-${photo.id.slice(-2)}.jpg"`;
    if (!("body" in real)) return new Response(null, { status: 304, headers });
    return new Response((real as R2ObjectBody).body, { headers });
  }
  const disposition: Record<string, string> = download ? { "content-disposition": `attachment; filename="sample-${photo.id.slice(-2)}.svg"` } : {};
  return new Response(samplePhotoSvg(photo), { headers: { ...SVG_HEADERS, ...disposition } });
}

function zipResponse(kind: SampleKind, ids: string | null): Response {
  const wanted = ids === null ? null : new Set(ids.split(","));
  const photos = SAMPLES[kind].photos.filter((p) => wanted === null || wanted.has(p.id));
  const encoder = new TextEncoder();
  const entries = photos.map((p) => ({
    name: `${p.guest.toLowerCase().replace(/[^a-z]+/g, "-")}-${p.id.slice(-2)}.svg`,
    time: Date.now(),
    open: async () => new Blob([encoder.encode(samplePhotoSvg(p))]).stream(),
  }));
  return new Response(zipStream(entries), {
    headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="sample-event.zip"', "x-content-type-options": "nosniff" },
  });
}

async function postedComment(request: Request): Promise<string | null> {
  const data: unknown = await request.json().catch(() => null);
  const isObject = typeof data === "object" && data !== null && "body" in data;
  if (!isObject || typeof data.body !== "string") return null;
  const body = data.body.trim();
  const fits = body.length > 0 && body.length <= COMMENT_MAX;
  return fits ? body : null;
}

function sampleSlideshow(kind: SampleKind): Promise<Response> {
  return slideshowDocument({
    name: SAMPLES[kind].name,
    base: `/e/${sampleToken(kind)}`,
    joinUrl: `${SHARE_ORIGIN}${demoPath(kind)}`,
    hint: "Scan to add your photos",
    fill: WRAPPERS[SAMPLES[kind].wrapper].fill,
    samplePhotoIds: SAMPLES[kind].photos.map((p) => p.id),
  });
}

async function demoRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.slice(DEMO_PATH_PREFIX.length);
  const kind = parseSampleKind(KIND_PATTERN.exec(path)?.[1]);
  const { photos, likers } = SAMPLES[kind];
  const rest = path.replace(KIND_PATTERN, "");
  const method = request.method;
  if (rest === "/name" && method === "POST") return new Response(null, { status: 303, headers: { location: demoPath(kind) } });
  const samplePhotos = SAMPLE_PHOTOS_PATTERN.exec(path)?.[1];
  if (samplePhotos && method === "GET") return chooseSamplePhotos(samplePhotos);
  if (rest === "/slideshow" && method === "GET") return sampleSlideshow(kind);
  if (rest === "/qr.svg" && method === "GET") return new Response(qrSvg(`${SHARE_ORIGIN}${demoPath(kind)}`), { headers: SVG_HEADERS });
  if (rest === "/photos.zip" && method === "GET") return zipResponse(kind, url.searchParams.get("ids"));
  const action = PHOTO_ACTION_PATTERN.exec(rest);
  const photo = photos.find((p) => p.id === action?.[1]);
  if (!action || !photo) return notFound();
  const wanted = action[2]!;
  if ((wanted === "thumb" || wanted === "display" || wanted === "original") && method === "GET") {
    return photoFile(request, env, photo, wanted, wanted === "original" && url.searchParams.has("download"));
  }
  const isLike = wanted === "like" && (method === "POST" || method === "DELETE");
  if (isLike) return Response.json({ liked: method === "POST", count: photo.likes + (method === "POST" ? 1 : 0) });
  if (wanted === "like" && method === "GET") return Response.json({ names: likers.slice(0, photo.likes) });
  if (wanted === "comments" && method === "GET") return Response.json({ comments: photo.comments.map((c, i) => ({ id: i + 1, ...c })) });
  if (wanted === "comments" && method === "POST") {
    const body = await postedComment(request);
    if (body === null) return new Response(`Comments must be 1 to ${COMMENT_MAX} characters.`, { status: 400 });
    return Response.json({ id: photo.comments.length + 1, guest_name: DEMO_GUEST, body });
  }
  return notFound();
}
