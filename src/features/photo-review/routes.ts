import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { notFound } from "../../core/html";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { removePhoto } from "../photo-actions";
import { approvePhotos, isPending, resolveReports } from "./queries";

export const routes = new Hono<AppEnv>();

routes.post("/review/:target{all|[0-9a-f-]{36}}/:action{approve|delete}", ownedEventGate(), (c) =>
  reviewPhoto(c.env, c.var.event, c.req.param("target"), c.req.param("action")),
);
routes.post("/reports/:photoId{[0-9a-f-]{36}}/:action{keep|delete}", ownedEventGate(), (c) =>
  resolveReport(c.env, c.var.event, c.req.param("photoId"), c.req.param("action")),
);

function backToEvent(event: OwnedEvent): Response {
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

async function deleteAndGoBack(env: Env, event: OwnedEvent, photoId: string): Promise<Response> {
  const removed = await removePhoto(env, event, photoId);
  return removed.status === 204 ? backToEvent(event) : removed;
}

async function reviewPhoto(env: Env, event: OwnedEvent, target: string, action: string): Promise<Response> {
  if (action === "approve") {
    const changes = await approvePhotos(env, event.id, target);
    return changes === 0 && target !== "all" ? notFound() : backToEvent(event);
  }
  if (target === "all") return notFound();
  if (!(await isPending(env, event.id, target))) return notFound();
  return deleteAndGoBack(env, event, target);
}

async function resolveReport(env: Env, event: OwnedEvent, photoId: string, action: string): Promise<Response> {
  if (action === "delete") return deleteAndGoBack(env, event, photoId);
  const changes = await resolveReports(env, event.id, photoId);
  return changes === 0 ? notFound() : backToEvent(event);
}
