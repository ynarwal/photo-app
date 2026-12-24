import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { notFound } from "../../core/html";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { removePhoto } from "../photo-actions";
import { approveAll, approvePhoto, isPending, resolveReports } from "./queries";

type Waiter = Pick<ExecutionContext, "waitUntil">;

export const routes = new Hono<AppEnv>();

routes.post("/review/:target{all|[0-9a-f-]{36}}/:action{approve|delete}", ownedEventGate(), (c) =>
  reviewPhoto(c.req.raw, c.env, c.executionCtx, c.var.event, c.req.param("target"), c.req.param("action")),
);
routes.post("/reports/:photoId{[0-9a-f-]{36}}/:action{keep|delete}", ownedEventGate(), (c) =>
  resolveReport(c.env, c.executionCtx, c.var.event, c.req.param("photoId"), c.req.param("action")),
);

function backToEvent(event: OwnedEvent): Response {
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

async function deleteAndGoBack(env: Env, ctx: Waiter, event: OwnedEvent, photoId: string): Promise<Response> {
  const removed = await removePhoto(env, ctx, event, photoId);
  return removed.status === 204 ? backToEvent(event) : removed;
}

// The photos "Approve all" listed when the host saw it, so one that arrived since still waits. A page opened before
// the form sent them approves everything.
async function listedPhotos(request: Request): Promise<"all" | string[]> {
  const form = await request.formData().catch(() => null);
  const listed = form?.get("photos");
  return typeof listed === "string" ? listed.split(",") : "all";
}

async function reviewPhoto(request: Request, env: Env, ctx: Waiter, event: OwnedEvent, target: string, action: string): Promise<Response> {
  if (action === "approve") {
    if (target === "all") {
      await approveAll(env, event.id, await listedPhotos(request));
      return backToEvent(event);
    }
    const changes = await approvePhoto(env, event.id, target);
    return changes === 0 ? notFound() : backToEvent(event);
  }
  if (target === "all") return notFound();
  if (!(await isPending(env, event.id, target))) return notFound();
  return deleteAndGoBack(env, ctx, event, target);
}

async function resolveReport(env: Env, ctx: Waiter, event: OwnedEvent, photoId: string, action: string): Promise<Response> {
  if (action === "delete") return deleteAndGoBack(env, ctx, event, photoId);
  const changes = await resolveReports(env, event.id, photoId);
  return changes === 0 ? notFound() : backToEvent(event);
}
