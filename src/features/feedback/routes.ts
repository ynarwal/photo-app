import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { sessionEmail } from "../../core/host-session";
import { parseAnswer, parseNote, type FeedbackValues, type ParsedAnswer, type ParsedNote } from "./note";
import { claimAttempt, findRecentNote, saveAnswer, saveNote } from "./queries";
import { feedbackPage, type FeedbackView } from "./views";

const FEEDBACK_PATH = "/feedback";
const EMPTY: FeedbackValues = { kind: "idea", message: "", email: "" };

export const routes = new Hono<AppEnv>();

routes.get(FEEDBACK_PATH, (c) => showPage(c.req.raw, c.env));
routes.post(FEEDBACK_PATH, async (c) => receiveNote(c.req.raw, c.env, parseNote(await sentForm(c.req.raw))));
routes.post(`${FEEDBACK_PATH}/answer`, async (c) => receiveAnswer(c.req.raw, c.env, parseAnswer(await sentForm(c.req.raw))));

function sentForm(body: Request): Promise<FormData> {
  return body.formData().catch(() => new FormData());
}

async function respond(request: Request, env: Env, view: FeedbackView, status = 200): Promise<Response> {
  const isHost = (await sessionEmail(request, env)) !== null;
  return feedbackPage(view, isHost, status);
}

function sentRedirect(token: string): Response {
  return new Response(null, { status: 303, headers: { location: `${FEEDBACK_PATH}?sent=${encodeURIComponent(token)}` } });
}

async function showPage(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get("sent");
  const note = token === null ? null : await findRecentNote(env, token, Date.now());
  return respond(request, env, note ? { kind: "sent", note } : { kind: "form", values: EMPTY, refusal: null });
}

async function receiveNote(request: Request, env: Env, parsed: ParsedNote): Promise<Response> {
  if (parsed.kind === "refused") return respond(request, env, { kind: "form", values: parsed.values, refusal: parsed.refusal }, 400);
  const { note } = parsed;
  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await claimAttempt(env, ip, now))) {
    const refusal = { field: null, error: "You’ve sent a lot in the last hour. Keep this one and send it a bit later." };
    return respond(request, env, { kind: "form", values: { ...note, email: note.email ?? "" }, refusal }, 429);
  }
  return sentRedirect(await saveNote(env, note, now));
}

async function receiveAnswer(request: Request, env: Env, { token, answer }: ParsedAnswer): Promise<Response> {
  const now = Date.now();
  const note = await findRecentNote(env, token, now);
  if (!note) {
    const refusal = { field: null, error: "That question has closed, but you can send this as a new note." };
    return respond(request, env, { kind: "form", values: { ...EMPTY, message: answer }, refusal }, 400);
  }
  if (answer !== "") await saveAnswer(env, { token, answer }, now);
  return sentRedirect(token);
}
