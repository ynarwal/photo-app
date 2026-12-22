import type { OpenEvent } from "../../../core/queries";
import { notFound } from "../../../core/html";
import { viewablePhoto } from "../queries";
import { clipSize, getClip, type ClipRange } from "./queries";

const HEADERS = { "accept-ranges": "bytes", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, noimageindex" };

// Players ask for one range at a time. Anything else gets the whole clip.
export function parseClipRange(header: string | null): ClipRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!match) return null;
  const [, first = "", last = ""] = match;
  if (first === "") return last === "" ? null : { suffix: Number(last) };
  const offset = Number(first);
  if (last === "") return { offset };
  return Number(last) < offset ? null : { offset, length: Number(last) - offset + 1 };
}

// An iPhone's .mov is laid out like an MP4, and some browsers refuse to play it under its own name.
function playableType(contentType: string): string {
  return contentType === "video/quicktime" ? "video/mp4" : contentType;
}

export async function playClip(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const photo = await viewablePhoto(request, env, event, id);
  if (!photo || !photo.contentType.startsWith("video/")) return notFound();
  const range = parseClipRange(request.headers.get("range"));
  const start = range && "offset" in range ? range.offset : 0;
  if (start > 0) {
    const size = await clipSize(env, photo);
    if (size !== null && start >= size) return new Response(null, { status: 416, headers: { ...HEADERS, "content-range": `bytes */${size}` } });
  }
  const object = await getClip(env, photo, range, request.headers);
  if (!object) return notFound();
  const headers = { ...HEADERS, etag: object.httpEtag, "content-type": playableType(object.httpMetadata?.contentType ?? photo.contentType) };
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  if (!range) return new Response(object.body, { headers: { ...headers, "content-length": String(object.size) } });
  const { offset, length } = sentRange(range, object.size);
  return new Response(object.body, { status: 206, headers: { ...headers, "content-range": `bytes ${offset}-${offset + length - 1}/${object.size}`, "content-length": String(length) } });
}

function sentRange(range: ClipRange, size: number): { offset: number; length: number } {
  if ("suffix" in range) {
    const length = Math.min(range.suffix, size);
    return { offset: size - length, length };
  }
  return { offset: range.offset, length: Math.min(range.length ?? size, size - range.offset) };
}
