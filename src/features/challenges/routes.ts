import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { badRequest, notFound } from "../../core/html";
import { ownedEventGate } from "../../core/host-session";
import { CHALLENGES_MAX, CHALLENGE_NAME_MAX } from "./views";
import { challengeCount, findAlbumByName, findChallenge, insertChallenge, makeAlbumAChallenge, moveChallenge, removeChallenge } from "./queries";

export const routes = new Hono<AppEnv>();

const CHALLENGE_ID = "/challenges/:challengeId{[0-9]+}";

routes.post("/challenges", ownedEventGate(), (c) => addChallenge(c.req.raw, c.env, c.var.event.id));
routes.post(`${CHALLENGE_ID}/up`, ownedEventGate(), (c) => changeChallenge(c.env, c.var.event.id, c.req.param("challengeId"), "up"));
routes.post(`${CHALLENGE_ID}/down`, ownedEventGate(), (c) => changeChallenge(c.env, c.var.event.id, c.req.param("challengeId"), "down"));
routes.post(`${CHALLENGE_ID}/remove`, ownedEventGate(), (c) => changeChallenge(c.env, c.var.event.id, c.req.param("challengeId"), "remove"));

function backToEvent(eventId: number): Response {
  return new Response(null, { status: 303, headers: { location: `/host/events/${eventId}#challenges` } });
}

async function addChallenge(request: Request, env: Env, eventId: number): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const name = String(form?.get("name") ?? "").trim();
  if (!name) return badRequest("Enter a challenge.");
  if (name.length > CHALLENGE_NAME_MAX) return badRequest(`Challenges must be ${CHALLENGE_NAME_MAX} characters or fewer.`);

  const existing = await findAlbumByName(env, eventId, name);
  const isAlreadyChallenge = existing !== null && existing.position !== null;
  if (isAlreadyChallenge) return backToEvent(eventId);
  if ((await challengeCount(env, eventId)) >= CHALLENGES_MAX) return badRequest(`You can have up to ${CHALLENGES_MAX} photo challenges.`);

  if (existing) await makeAlbumAChallenge(env, eventId, existing.id);
  else await insertChallenge(env, eventId, name);
  return backToEvent(eventId);
}

async function changeChallenge(env: Env, eventId: number, albumId: string, action: "up" | "down" | "remove"): Promise<Response> {
  const challenge = await findChallenge(env, eventId, albumId);
  if (!challenge) return notFound();
  if (action === "remove") await removeChallenge(env, challenge);
  else await moveChallenge(env, eventId, challenge, action);
  return backToEvent(eventId);
}
