import { earlyRead } from "../../core/early-reads";
import { countGuest } from "../plans";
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

// guestId is null for the host, who never counts as a guest.
function withGuestCount(env: Env, eventId: number, guestId: string | null, insert: D1PreparedStatement): D1PreparedStatement[] {
  return guestId ? [insert, countGuest(env, eventId, guestId)] : [insert];
}

export async function saveNote(env: Env, eventId: number, guestId: string | null, note: Note): Promise<void> {
  const insert = env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES (?, ?, ?, ?, ?)").bind(
    note.id,
    eventId,
    note.guest_name,
    note.body,
    note.created_at,
  );
  await env.DB.batch(withGuestCount(env, eventId, guestId, insert));
}

export async function saveVoice(env: Env, eventId: number, guestId: string | null, voice: Voice, bytes: Uint8Array): Promise<void> {
  const key = audioKey(eventId, voice.id);
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: voice.audio_type } });
  try {
    const insert = env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
      voice.id,
      eventId,
      voice.guest_name,
      voice.audio_type,
      voice.duration_s,
      voice.created_at,
    );
    await env.DB.batch(withGuestCount(env, eventId, guestId, insert));
  } catch (err) {
    // The database can save the row and still lose its answer. If this check fails too, the file stays, and goes with the event.
    if (await messageExists(env, eventId, voice.id)) {
      console.warn(`saved a voice message, but lost the database's answer: ${err instanceof Error ? err.message : "unknown error"}`);
      return;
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
