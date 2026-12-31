import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { eventChallenges } from "../challenges";
import { eventStats } from "../stats";
import { parseAgentRequest, repliesSinceHost } from "./conversation";
import { eventTools } from "./event-tools";
import { isAgentOn } from "./flag";
import { askModel } from "./model";
import { signedInMember } from "../host-home";
import { isPhotoLocationOn } from "../photo-map";
import { newEventTools } from "./new-event-tools";
import { eventPrompt, newEventPrompt } from "./prompt";
import { CONVERSATION_MAX, type AgentReply, type AgentRequest, type AssistantTurn } from "./protocol";
import { claimAgentCall } from "./queries";
import { planCalls, toolSchemas, type Tool } from "./tools";

const MAX_REPLIES_PER_MESSAGE = 6;
// The browser trims the turns to CONVERSATION_MAX and sends today's date around them.
const BODY_MAX = CONVERSATION_MAX + 100;
const OUT_OF_STEPS = "I’ve done what I can in one go. Tell me what you’d like next.";

export const routes = new Hono<AppEnv>();

routes.use("/host/agent", async (c, next) => (isAgentOn(c.env) ? next() : notFound()));
routes.use(`${HOST_EVENT_BASE_PATH}/agent`, async (c, next) => (isAgentOn(c.env) ? next() : notFound()));
routes.post("/host/agent", (c) => helpWithNewEvent(c.req.raw, c.env));
routes.post(`${HOST_EVENT_BASE_PATH}/agent`, ownedEventGate(), (c) => helpWithEvent(c.req.raw, c.env, c.var.event));

async function helpWithNewEvent(request: Request, env: Env): Promise<Response> {
  const host = await signedInMember(request, env);
  if (!host) return badRequest("Please sign in again.", 401);
  const asked = await readRequest(request);
  if (asked instanceof Response) return asked;
  const { email, sites } = host;
  return reply(env, email, asked, newEventPrompt(asked.today, sites), newEventTools(sites));
}

async function helpWithEvent(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const asked = await readRequest(request);
  if (asked instanceof Response) return asked;
  const [challenges, stats] = await Promise.all([eventChallenges(env, event.id), eventStats(env, event.id)]);
  const hasPhotoLocations = isPhotoLocationOn(env);
  const system = eventPrompt(event, challenges, stats, asked.today, hasPhotoLocations);
  return reply(env, event.signed_in_email, asked, system, eventTools(event, challenges, hasPhotoLocations));
}

async function readRequest(request: Request): Promise<AgentRequest | Response> {
  const body = await request.text();
  if (body.length > BODY_MAX) return badRequest("This chat has got too long. Reload the page to start again.", 413);
  return parseAgentRequest(body) ?? badRequest("We couldn’t read that message. Please try again.");
}

async function reply(env: Env, hostEmail: string, { turns }: AgentRequest, system: string, tools: Tool[]): Promise<Response> {
  if (!(await claimAgentCall(env, hostEmail, Date.now()))) return badRequest("The assistant has reached its limit for today. You can still change everything on this page yourself.", 429);
  const mayCallTools = repliesSinceHost(turns) < MAX_REPLIES_PER_MESSAGE;
  const question = { system, turns, tools: toolSchemas(tools), mayCallTools };
  let answer = await askModel(env, { ...question, mayReason: true });
  // Now and then the model reasons until it runs out of room, so the second try answers straight away.
  if (!answer && (await claimAgentCall(env, hostEmail, Date.now()))) answer = await askModel(env, { ...question, mayReason: false });
  if (!answer) return badRequest("The assistant couldn’t answer. Please try again.", 502);
  const turn: AssistantTurn = mayCallTools ? answer : { role: "assistant", text: answer.text || OUT_OF_STEPS, calls: [] };
  const agentReply: AgentReply = { turn, planned: planCalls(tools, turn.calls) };
  return Response.json(agentReply, { headers: { "cache-control": "no-store" } });
}
