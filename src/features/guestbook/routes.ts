import { Hono } from "hono";
import type { AppEnv, Emit } from "../../core/feature";
import { eventGate, paidOnly } from "../../core/access";
import type { OpenEvent } from "../../core/queries";
import type { EventRow } from "../../core/event";
import { signedGuestId } from "../../core/guest-id";
import { eventHost, actingName } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import { attachmentHeader, slug } from "../../core/photos";
import { zipStream, type ZipEntry } from "../../core/zip";
import { NOTE_MAX, VOICE_MAX_SECONDS } from "./views";
import { deleteMessage, findVoiceType, loadMessages, messageExists, messages, readVoice, saveNote, saveVoice, type AudioType, type Message, type Note, type Voice } from "./queries";

const VOICE_MAX_BYTES = 4 * 1024 * 1024;
const RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/;
const AUDIO_EXTENSIONS: Record<AudioType, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

export const routes = new Hono<AppEnv>();

const noGuestbook = () => badRequest("This event has no guestbook.", 403);

routes.get("/guestbook", eventGate(), (c) => listMessages(c.env, c.var.event));
routes.post("/guestbook", eventGate(), paidOnly(noGuestbook), (c) => postNote(c.req.raw, c.env, c.var.event, c.var.emit));
routes.get("/guestbook.zip", eventGate(), (c) => downloadGuestbook(c.req.raw, c.env, c.var.event));
routes.post("/guestbook/voice", eventGate(), paidOnly(noGuestbook), (c) => postVoice(c.req.raw, c.env, c.var.event, c.var.emit));
routes.get("/guestbook/:id{[0-9a-f-]{36}}/audio", eventGate(), (c) => serveAudio(c.req.raw, c.env, c.var.event, c.req.param("id")));
routes.post("/guestbook/:id{[0-9a-f-]{36}}/delete", eventGate(), (c) => removeMessage(c.req.raw, c.env, c.var.event, c.req.param("id")));

async function listMessages(env: Env, event: OpenEvent): Promise<Response> {
  return Response.json({ messages: await messages.load(env, event.id) }, { headers: { "cache-control": "private, no-store" } });
}

// guestId is null for the host, who never counts as a guest.
type Author = { event: OpenEvent; name: string; guestId: string | null };

const NO_GUEST_ID_MESSAGE = "Reload the page to send your note.";
const NOTE_LIMIT_MESSAGE = "You’ve left a lot of notes in the last hour. You can add more shortly.";
const VOICE_LIMIT_MESSAGE = "You’ve left a lot of voice messages in the last hour. You can add more shortly.";

async function findAuthor(request: Request, env: Env, event: OpenEvent): Promise<Author | Response> {
  if (event.just_me === 1) return noGuestbook();
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  if (await eventHost(request, env, event)) return { event, name, guestId: null };
  // The event page gives every guest a signed id, so a note without one would count a guest nobody let in.
  const id = await signedGuestId(request, env, event);
  if (!id) return badRequest(NO_GUEST_ID_MESSAGE, 403);
  return { event, name, guestId: id };
}

async function created(emit: Emit, author: Author, message: Message): Promise<Response> {
  if (author.guestId) emit("guestContributed", { eventId: author.event.id });
  return Response.json(message, { status: 201 });
}

async function postNote(request: Request, env: Env, event: OpenEvent, emit: Emit): Promise<Response> {
  const author = await findAuthor(request, env, event);
  if (author instanceof Response) return author;
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "body" in data ? data.body : null;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return badRequest("Write a note first.");
  if (body.length > NOTE_MAX) return badRequest(`Notes must be ${NOTE_MAX} characters or fewer.`);
  const note: Note = { id: crypto.randomUUID(), guest_name: author.name, created_at: Date.now(), kind: "note", body };
  if ((await saveNote(env, event.id, author.guestId, note)) === "over limit") return badRequest(NOTE_LIMIT_MESSAGE, 429);
  return await created(emit, author, note);
}

function parseAudioType(header: string | null): AudioType | null {
  const base = (header ?? "").split(";")[0]!.trim().toLowerCase();
  return base === "audio/webm" || base === "audio/mp4" || base === "audio/ogg" ? base : null;
}

function parseDuration(raw: string | null): number | null {
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const seconds = Number(raw);
  return seconds >= 1 && seconds <= VOICE_MAX_SECONDS ? seconds : null;
}

function startsLike(bytes: Uint8Array, type: AudioType): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (type === "audio/webm") return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (type === "audio/ogg") return ascii(0, 4) === "OggS";
  return ascii(4, 8) === "ftyp";
}

// Stops reading as soon as the body passes the cap, so a huge upload never sits in memory.
async function readCapped(body: ReadableStream<Uint8Array> | null, cap: number): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function postVoice(request: Request, env: Env, event: OpenEvent, emit: Emit): Promise<Response> {
  const author = await findAuthor(request, env, event);
  if (author instanceof Response) return author;
  const type = parseAudioType(request.headers.get("content-type"));
  if (!type) return badRequest("Only voice recordings are allowed.", 415);
  const duration = parseDuration(new URL(request.url).searchParams.get("duration"));
  if (!duration) return badRequest(`Voice messages must be 1 to ${VOICE_MAX_SECONDS} seconds long.`);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > VOICE_MAX_BYTES) return badRequest("That recording is too large.", 413);
  const bytes = await readCapped(request.body, VOICE_MAX_BYTES);
  if (!bytes) return badRequest("That recording is too large.", 413);
  if (bytes.byteLength === 0) return badRequest("The recording is empty.");
  if (!startsLike(bytes, type)) return badRequest("Only voice recordings are allowed.", 415);

  const voice: Voice = { id: crypto.randomUUID(), guest_name: author.name, created_at: Date.now(), kind: "voice", audio_type: type, duration_s: duration };
  if ((await saveVoice(env, event.id, author.guestId, voice, bytes)) === "over limit") return badRequest(VOICE_LIMIT_MESSAGE, 429);
  return await created(emit, author, voice);
}

function parseRange(header: string | null): R2Range | null {
  const match = RANGE_PATTERN.exec(header ?? "");
  if (!match) return null;
  const [, start, end] = match;
  if (start === "" && end === "") return null;
  if (start === "") return { suffix: Number(end) };
  const offset = Number(start);
  return end === "" ? { offset } : { offset, length: Number(end) - offset + 1 };
}

async function serveAudio(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  const range = parseRange(request.headers.get("range"));
  const [audioType, object] = await Promise.all([findVoiceType(env, event.id, id), readVoice(env, event.id, id, range)]);
  if (!audioType) {
    await object?.body.cancel();
    return notFound();
  }
  if (!object) return range ? new Response(null, { status: 416 }) : notFound();
  const headers: Record<string, string> = {
    "content-type": audioType,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=86400",
    "x-content-type-options": "nosniff",
  };
  const served = object.range as { offset: number; length: number } | undefined;
  if (!range || !served) return new Response(object.body, { headers: { ...headers, "content-length": String(object.size) } });
  const last = served.offset + served.length - 1;
  return new Response(object.body, {
    status: 206,
    headers: { ...headers, "content-range": `bytes ${served.offset}-${last}/${object.size}`, "content-length": String(served.length) },
  });
}

// The notes text file and the voice notes, oldest first, under a folder prefix like "guestbook/" or "".
export async function guestbookEntries(env: Env, event: EventRow, folder: string): Promise<ZipEntry[]> {
  const messages = (await loadMessages(env, event.id)).reverse();
  const audioName = (m: Message) => `${slug(m.guest_name, "guest")}-${m.id.slice(0, 8)}.${m.kind === "voice" ? AUDIO_EXTENSIONS[m.audio_type] : "txt"}`;
  const lines = messages.map((m) => {
    const when = new Date(m.created_at).toISOString();
    return m.kind === "note" ? `${m.guest_name} (${when})\n${m.body}` : `${m.guest_name} (${when})\nVoice note: ${audioName(m)}`;
  });
  const text = new Blob([lines.join("\n\n")]);
  const entries: ZipEntry[] = [{ name: `${folder}guestbook.txt`, time: Date.now(), size: text.size, open: async () => text.stream() }];
  for (const m of messages) {
    if (m.kind !== "voice") continue;
    entries.push({ name: `${folder}${audioName(m)}`, time: m.created_at, open: async () => (await readVoice(env, event.id, m.id, null))?.body ?? null });
  }
  return entries;
}

async function downloadGuestbook(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  if (!(await eventHost(request, env, event))) return badRequest("Only the host can download the guestbook.", 403);
  return new Response(zipStream(await guestbookEntries(env, event, "")), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": attachmentHeader(`${slug(event.name, "event")}-guestbook.zip`),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function removeMessage(request: Request, env: Env, event: OpenEvent, id: string): Promise<Response> {
  if (!(await messageExists(env, event.id, id))) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can delete guestbook messages.", 403);
  await deleteMessage(env, host.eventId, id);
  return new Response(null, { status: 204 });
}
