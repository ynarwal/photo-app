import { earlyRead } from "../../core/early-reads";
import type { GuestbookRow } from "../../core/db-rows.generated";

export type AudioType = "audio/webm" | "audio/mp4" | "audio/ogg";
type MessageRow = Pick<GuestbookRow, "id" | "guest_name" | "body" | "duration_s" | "created_at"> & { audio_type: AudioType | null };
export type Note = { id: string; guest_name: string; created_at: number; kind: "note"; body: string };
export type Voice = { id: string; guest_name: string; created_at: number; kind: "voice"; audio_type: AudioType; duration_s: number };
export type Message = Note | Voice;

function audioKey(eventId: number, id: string): string {
  return `events/${eventId}/guestbook/${id}`;
}

function toMessage(row: MessageRow): Message {
  const base = { id: row.id, guest_name: row.guest_name, created_at: row.created_at };
  if (row.audio_type) return { ...base, kind: "voice", audio_type: row.audio_type, duration_s: row.duration_s ?? 0 };
  return { ...base, kind: "note", body: row.body ?? "" };
}

export function messageCountStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT COUNT(*) AS n FROM guestbook WHERE event_id = ?").bind(eventId);
}

export function messageCount(result: D1Result): number {
  const row = result.results[0];
  const count = typeof row === "object" && row !== null && "n" in row ? row.n : null;
  if (typeof count !== "number") throw new Error("The guestbook's message count row has no count");
  return count;
}

export const messages = earlyRead(loadMessages);

export async function loadMessages(env: Env, eventId: number): Promise<Message[]> {
  const rows = await env.DB.prepare(
    "SELECT id, guest_name, body, audio_type, duration_s, created_at FROM guestbook WHERE event_id = ? ORDER BY created_at DESC, rowid DESC",
  )
    .bind(eventId)
    .all<MessageRow>();
  return rows.results.map(toMessage);
}

// Far above what a guest at the party leaves, so only a stuck phone or a script meets them.
export const NOTES_PER_HOUR = 20;
export const VOICES_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

// "saved", or "over limit" when the guest has left as many of this kind as an hour allows, and nothing was stored.
export type SaveResult = "saved" | "over limit";

// Each insert writes nothing when the guest (?1, null for the host) already has the hour's limit (?4) of its kind in the event.
function insertNote(env: Env, eventId: number, guestId: string | null, note: Note): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO guestbook (id, event_id, guest_name, body, created_at, guest_id) SELECT ?5, ?2, ?6, ?7, ?8, ?1
      WHERE ?1 IS NULL OR (SELECT COUNT(*) FROM guestbook
        WHERE guest_id = ?1 AND event_id = ?2 AND created_at > ?3 AND audio_type IS NULL) < ?4`,
  ).bind(guestId, eventId, note.created_at - HOUR_MS, NOTES_PER_HOUR, note.id, note.guest_name, note.body, note.created_at);
}

function insertVoice(env: Env, eventId: number, guestId: string | null, voice: Voice): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at, guest_id) SELECT ?5, ?2, ?6, ?7, ?8, ?9, ?1
      WHERE ?1 IS NULL OR (SELECT COUNT(*) FROM guestbook
        WHERE guest_id = ?1 AND event_id = ?2 AND created_at > ?3 AND audio_type IS NOT NULL) < ?4`,
  ).bind(guestId, eventId, voice.created_at - HOUR_MS, VOICES_PER_HOUR, voice.id, voice.guest_name, voice.audio_type, voice.duration_s, voice.created_at);
}

// Checked before the upload, so a refused recording never reaches storage.
async function hasVoiceRoom(env: Env, eventId: number, guestId: string | null, now: number): Promise<boolean> {
  if (!guestId) return true;
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM guestbook WHERE guest_id = ? AND event_id = ? AND created_at > ? AND audio_type IS NOT NULL",
  )
    .bind(guestId, eventId, now - HOUR_MS)
    .first();
  const count = row?.n;
  if (typeof count !== "number") throw new Error("The guestbook's voice message count row has no count");
  return count < VOICES_PER_HOUR;
}

// Counts the guest towards the event's plan, as plans' countGuest does, but only when their entry was saved.
async function insertCounted(env: Env, eventId: number, guestId: string | null, entryId: string, insert: D1PreparedStatement): Promise<SaveResult> {
  const count = env.DB.prepare(
    "INSERT OR IGNORE INTO event_guests (event_id, guest_id, counted_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM guestbook WHERE id = ?)",
  ).bind(eventId, guestId, Date.now(), entryId);
  const [inserted] = await env.DB.batch(guestId ? [insert, count] : [insert]);
  return (inserted?.meta.changes ?? 0) > 0 ? "saved" : "over limit";
}

export async function saveNote(env: Env, eventId: number, guestId: string | null, note: Note): Promise<SaveResult> {
  return await insertCounted(env, eventId, guestId, note.id, insertNote(env, eventId, guestId, note));
}

export async function saveVoice(env: Env, eventId: number, guestId: string | null, voice: Voice, bytes: Uint8Array): Promise<SaveResult> {
  if (!(await hasVoiceRoom(env, eventId, guestId, voice.created_at))) return "over limit";
  const key = audioKey(eventId, voice.id);
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: voice.audio_type } });
  try {
    // Another of the guest's recordings can take the hour's last place between the check and here.
    const result = await insertCounted(env, eventId, guestId, voice.id, insertVoice(env, eventId, guestId, voice));
    if (result === "over limit") await env.PHOTOS.delete(key);
    return result;
  } catch (err) {
    // The database can save the row and still lose its answer. If this check fails too, the file stays, and goes with the event.
    if (await messageExists(env, eventId, voice.id)) {
      console.warn(`saved a voice message, but lost the database's answer: ${err instanceof Error ? err.message : "unknown error"}`);
      return "saved";
    }
    await env.PHOTOS.delete(key);
    throw err;
  }
}

export async function findVoiceType(env: Env, eventId: number, id: string): Promise<AudioType | null> {
  const row = await env.DB.prepare("SELECT audio_type FROM guestbook WHERE id = ? AND event_id = ? AND audio_type IS NOT NULL")
    .bind(id, eventId)
    .first<{ audio_type: AudioType }>();
  return row?.audio_type ?? null;
}

// A range R2 can't serve reads as null, so the caller can answer 416.
export async function readVoice(env: Env, eventId: number, id: string, range: R2Range | null): Promise<R2ObjectBody | null> {
  const key = audioKey(eventId, id);
  return range ? await env.PHOTOS.get(key, { range }).catch(() => null) : await env.PHOTOS.get(key);
}

export async function messageExists(env: Env, eventId: number, id: string): Promise<boolean> {
  const exists = await env.DB.prepare("SELECT 1 AS ok FROM guestbook WHERE id = ? AND event_id = ?").bind(id, eventId).first();
  return exists !== null;
}

export async function deleteMessage(env: Env, eventId: number, id: string): Promise<void> {
  await env.DB.prepare("DELETE FROM guestbook WHERE id = ? AND event_id = ?").bind(id, eventId).run();
  await env.PHOTOS.delete(audioKey(eventId, id));
}
