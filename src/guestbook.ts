import { guestId, guestIdSetCookie, type EventRow } from "./core/event";
import { findEvent, type OpenEvent } from "./core/queries";
import { eventHost, actingName } from "./core/host-session";
import { countGuest, emailHostAtLimits, hasPaidFeatures } from "./plans";
import { badRequest, notFound } from "./core/html";
import { attachmentHeader, slug } from "./photos";
import { zipStream, type ZipEntry } from "./zip";

const GUESTBOOK_PATH_PATTERN = /^\/e\/([^/]+)\/guestbook$/;
const GUESTBOOK_VOICE_PATH_PATTERN = /^\/e\/([^/]+)\/guestbook\/voice$/;
const GUESTBOOK_AUDIO_PATH_PATTERN = /^\/e\/([^/]+)\/guestbook\/([0-9a-f-]{36})\/audio$/;
const GUESTBOOK_DELETE_PATH_PATTERN = /^\/e\/([^/]+)\/guestbook\/([0-9a-f-]{36})\/delete$/;
const GUESTBOOK_ZIP_PATH_PATTERN = /^\/e\/([^/]+)\/guestbook\.zip$/;
const RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/;

export const NOTE_MAX = 1000;
export const VOICE_MAX_SECONDS = 60;
export const VOICE_MAX_BYTES = 4 * 1024 * 1024;

type AudioType = "audio/webm" | "audio/mp4" | "audio/ogg";
type MessageRow = { id: string; guest_name: string; body: string | null; audio_type: AudioType | null; duration_s: number | null; created_at: number };
type Message =
  | { id: string; guest_name: string; created_at: number; kind: "note"; body: string }
  | { id: string; guest_name: string; created_at: number; kind: "voice"; audio_type: AudioType; duration_s: number };

export async function guestbookRoute(request: Request, env: Env, path: string): Promise<Response | null> {
  const listMatch = GUESTBOOK_PATH_PATTERN.exec(path);
  if (listMatch) {
    if (request.method === "GET") return listMessages(env, listMatch[1]!);
    return request.method === "POST" ? postNote(request, env, listMatch[1]!) : notFound();
  }
  const zipMatch = GUESTBOOK_ZIP_PATH_PATTERN.exec(path);
  if (zipMatch) return request.method === "GET" ? downloadGuestbook(request, env, zipMatch[1]!) : notFound();
  const voiceMatch = GUESTBOOK_VOICE_PATH_PATTERN.exec(path);
  if (voiceMatch) return request.method === "POST" ? postVoice(request, env, voiceMatch[1]!) : notFound();
  const audioMatch = GUESTBOOK_AUDIO_PATH_PATTERN.exec(path);
  if (audioMatch) return request.method === "GET" ? serveAudio(request, env, audioMatch[1]!, audioMatch[2]!) : notFound();
  const deleteMatch = GUESTBOOK_DELETE_PATH_PATTERN.exec(path);
  if (deleteMatch) return request.method === "POST" ? deleteMessage(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
  return null;
}

function audioKey(eventId: number, id: string): string {
  return `events/${eventId}/guestbook/${id}`;
}

function toMessage(row: MessageRow): Message {
  const base = { id: row.id, guest_name: row.guest_name, created_at: row.created_at };
  if (row.audio_type) return { ...base, kind: "voice", audio_type: row.audio_type, duration_s: row.duration_s ?? 0 };
  return { ...base, kind: "note", body: row.body ?? "" };
}

async function loadMessages(env: Env, eventId: number): Promise<Message[]> {
  const rows = await env.DB.prepare(
    "SELECT id, guest_name, body, audio_type, duration_s, created_at FROM guestbook WHERE event_id = ? ORDER BY created_at DESC, rowid DESC",
  )
    .bind(eventId)
    .all<MessageRow>();
  return rows.results.map(toMessage);
}

async function listMessages(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  return Response.json({ messages: await loadMessages(env, event.id) }, { headers: { "cache-control": "private, no-store" } });
}

// guestId is null for the host, who never counts as a guest; setCookie is set when the guest had no id yet.
type Author = { event: OpenEvent; name: string; guestId: string | null; setCookie: string | null };

async function findAuthor(request: Request, env: Env, token: string): Promise<Author | Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const hasGuestbook = event.just_me !== 1 && hasPaidFeatures(event.plan);
  if (!hasGuestbook) return badRequest("This event has no guestbook.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  if (await eventHost(request, env, event)) return { event, name, guestId: null, setCookie: null };
  const existing = guestId(request, token);
  const id = existing ?? crypto.randomUUID();
  return { event, name, guestId: id, setCookie: existing ? null : guestIdSetCookie(token, id) };
}

function authorWrites(env: Env, author: Author, insert: D1PreparedStatement): D1PreparedStatement[] {
  return author.guestId ? [insert, countGuest(env, author.event.id, author.guestId)] : [insert];
}

async function created(env: Env, author: Author, message: Message): Promise<Response> {
  if (author.guestId) await emailHostAtLimits(env, author.event.id);
  const response = Response.json(message, { status: 201 });
  if (author.setCookie) response.headers.append("set-cookie", author.setCookie);
  return response;
}

async function postNote(request: Request, env: Env, token: string): Promise<Response> {
  const author = await findAuthor(request, env, token);
  if (author instanceof Response) return author;
  const data: unknown = await request.json().catch(() => null);
  const raw = data && typeof data === "object" && "body" in data ? data.body : null;
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return badRequest("Write a note first.");
  if (body.length > NOTE_MAX) return badRequest(`Notes must be ${NOTE_MAX} characters or fewer.`);
  const message: Message = { id: crypto.randomUUID(), guest_name: author.name, created_at: Date.now(), kind: "note", body };
  const insert = env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES (?, ?, ?, ?, ?)").bind(
    message.id,
    author.event.id,
    message.guest_name,
    body,
    message.created_at,
  );
  await env.DB.batch(authorWrites(env, author, insert));
  return await created(env, author, message);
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

async function postVoice(request: Request, env: Env, token: string): Promise<Response> {
  const author = await findAuthor(request, env, token);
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

  const message: Message = { id: crypto.randomUUID(), guest_name: author.name, created_at: Date.now(), kind: "voice", audio_type: type, duration_s: duration };
  const key = audioKey(author.event.id, message.id);
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } });
  try {
    const insert = env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
      message.id,
      author.event.id,
      message.guest_name,
      type,
      duration,
      message.created_at,
    );
    await env.DB.batch(authorWrites(env, author, insert));
  } catch (err) {
    await env.PHOTOS.delete(key);
    throw err;
  }
  return await created(env, author, message);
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

async function serveAudio(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const row = await env.DB.prepare("SELECT audio_type FROM guestbook WHERE id = ? AND event_id = ? AND audio_type IS NOT NULL")
    .bind(id, event.id)
    .first<{ audio_type: AudioType }>();
  if (!row) return notFound();
  const range = parseRange(request.headers.get("range"));
  const key = audioKey(event.id, id);
  const object = range ? await env.PHOTOS.get(key, { range }).catch(() => null) : await env.PHOTOS.get(key);
  if (!object) return range ? new Response(null, { status: 416 }) : notFound();
  const headers: Record<string, string> = {
    "content-type": row.audio_type,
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

const AUDIO_EXTENSIONS: Record<AudioType, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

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
    entries.push({ name: `${folder}${audioName(m)}`, time: m.created_at, open: async () => (await env.PHOTOS.get(audioKey(event.id, m.id)))?.body ?? null });
  }
  return entries;
}

async function downloadGuestbook(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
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

async function deleteMessage(request: Request, env: Env, token: string, id: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const exists = await env.DB.prepare("SELECT 1 AS ok FROM guestbook WHERE id = ? AND event_id = ?").bind(id, event.id).first();
  if (!exists) return notFound();
  const host = await eventHost(request, env, event);
  if (!host) return badRequest("Only the host can delete guestbook messages.", 403);
  await env.DB.prepare("DELETE FROM guestbook WHERE id = ? AND event_id = ?").bind(id, host.eventId).run();
  await env.PHOTOS.delete(audioKey(host.eventId, id));
  return new Response(null, { status: 204 });
}
