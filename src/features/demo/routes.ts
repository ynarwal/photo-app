import { Hono } from "hono";
import type { AppEnv, EventPageParts } from "../../core/feature";
import { sessionEmail } from "../../core/host-session";
import { SHARE_ORIGIN, notFound } from "../../core/html";
import { COMMENT_MAX, SORTS } from "../event-page";
import { slideshowDocument } from "../slideshow";
import { zipStream } from "../../core/zip";
import { findUploadedSample, type PhotoKind } from "./queries";
import { SAMPLE_PHOTOS, samplePhotoSvg, type SamplePhoto } from "./sample-photos";
import { DEMO_GUEST, demoDocument, sampleEvent } from "./views";

const SAMPLE_LIKERS = ["Nana Rose", "Leo", "Sam", "Jordan", "Ana", "Priya", "Maya", "Theo", "Uncle Dev", "Kira", "Tomás", "Bea", "Felix"];
const DEMO_PATH_PREFIX = "/e/demo";
const PHOTO_ACTION_PATTERN = /^\/photos\/([0-9a-f-]{36})\/(thumb|display|original|like|comments)$/;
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
  if (params.get("fragment") === "1") return notFound();
  const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
  const by = SAMPLE_PHOTOS.some((p) => p.guest === params.get("by")) ? params.get("by")! : "";
  const mine = params.get("mine") === "1";
  const isSignedIn = (await sessionEmail(request, env)) !== null;
  const partsCss = parts.map((part) => part.css ?? "").join("");
  return demoDocument({ sort, by, mine, isSignedIn, partsCss });
}

async function photoFile(request: Request, env: Env, photo: SamplePhoto, kind: PhotoKind, download: boolean): Promise<Response> {
  const real = await findUploadedSample(env, request, photo.id, kind);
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

function zipResponse(ids: string | null): Response {
  const wanted = ids === null ? null : new Set(ids.split(","));
  const photos = SAMPLE_PHOTOS.filter((p) => wanted === null || wanted.has(p.id));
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

function sampleSlideshow(): Promise<Response> {
  return slideshowDocument({
    name: sampleEvent().name,
    base: DEMO_PATH_PREFIX,
    joinUrl: `${SHARE_ORIGIN}/demo`,
    hint: "Scan to add your photos",
    wrapper: "cobalt",
    samplePhotoIds: SAMPLE_PHOTOS.map((p) => p.id),
  });
}

async function demoRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const rest = url.pathname.slice(DEMO_PATH_PREFIX.length);
  const method = request.method;
  if (rest === "/name" && method === "POST") return new Response(null, { status: 303, headers: { location: "/demo" } });
  if (rest === "/slideshow" && method === "GET") return sampleSlideshow();
  if (rest === "/photos.zip" && method === "GET") return zipResponse(url.searchParams.get("ids"));
  const action = PHOTO_ACTION_PATTERN.exec(rest);
  const photo = SAMPLE_PHOTOS.find((p) => p.id === action?.[1]);
  if (!action || !photo) return notFound();
  const kind = action[2]!;
  if ((kind === "thumb" || kind === "display" || kind === "original") && method === "GET") {
    return photoFile(request, env, photo, kind, kind === "original" && url.searchParams.has("download"));
  }
  const isLike = kind === "like" && (method === "POST" || method === "DELETE");
  if (isLike) return Response.json({ liked: method === "POST", count: photo.likes + (method === "POST" ? 1 : 0) });
  if (kind === "like" && method === "GET") return Response.json({ names: SAMPLE_LIKERS.slice(0, photo.likes) });
  if (kind === "comments" && method === "GET") return Response.json({ comments: photo.comments.map((c, i) => ({ id: i + 1, ...c })) });
  if (kind === "comments" && method === "POST") {
    const body = await postedComment(request);
    if (body === null) return new Response(`Comments must be 1 to ${COMMENT_MAX} characters.`, { status: 400 });
    return Response.json({ id: photo.comments.length + 1, guest_name: DEMO_GUEST, body });
  }
  return notFound();
}
