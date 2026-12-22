import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { guestId } from "../../core/event";
import { badRequest } from "../../core/html";
import { downloadName } from "../../core/photos";
import type { OpenEvent } from "../../core/queries";
import { seesEveryone } from "../../core/reveal";
import { loadReels, type PagePlace, type Point, type Reel } from "./queries";

const POINT_PATTERN = /^(\d{1,15}),(\d{1,15})$/;

export const routes = new Hono<AppEnv>();

routes.get("/reels", eventGate(), (c) => reelFeed(c.req.raw, c.env, c.var.event));

function parsePoint(value: string): Point | null {
  const match = POINT_PATTERN.exec(value);
  return match ? { createdAt: Number(match[1]), seq: Number(match[2]) } : null;
}

export function parsePagePlace(params: URLSearchParams): PagePlace | null {
  for (const kind of ["older", "newer"] as const) {
    const value = params.get(kind);
    if (value === null) continue;
    const than = parsePoint(value);
    return than && { kind, than };
  }
  return { kind: "at", id: params.get("at") ?? "" };
}

function reelJson(event: OpenEvent, reel: Reel) {
  return {
    id: reel.id,
    point: `${reel.created_at},${reel.seq}`,
    name: reel.guest_name,
    at: reel.taken_at ?? reel.created_at,
    ms: reel.duration_ms,
    width: reel.width,
    height: reel.height,
    bytes: reel.original_bytes,
    saveName: downloadName(event.name, reel.id, reel.content_type),
    likes: reel.likes,
    comments: reel.comments,
    liked: reel.liked,
    mine: reel.mine,
    pending: reel.pending,
  };
}

async function reelFeed(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const place = parsePagePlace(new URL(request.url).searchParams);
  if (!place) return badRequest("That isn’t a place in the videos.");
  const viewer = { guestId: guestId(request, event.share_token) ?? "", seesEveryone: await seesEveryone(request, env, event) };
  const { reels, before, total } = await loadReels(env, event, viewer, place);
  const body = { reels: reels.map((reel) => reelJson(event, reel)), before, total };
  return Response.json(body, { headers: { "cache-control": "private, no-store" } });
}
