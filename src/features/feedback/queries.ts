import { randomToken } from "../../core/event";
import { parseKind, type NewNote, type ParsedAnswer, type SentNote } from "./note";

const HOUR_MS = 60 * 60 * 1000;
export const NOTES_PER_HOUR = 10;
export const FOLLOW_UP_MS = 30 * 60 * 1000;
const NOTES_PER_EMAIL = 50;

export type StoredNote = SentNote & { id: number };

function parseStoredNote(row: Record<string, unknown>): StoredNote {
  const { id, token, kind, message, email, answer } = row;
  const hasNote = typeof id === "number" && typeof token === "string" && typeof message === "string";
  const hasExtras = (email === null || typeof email === "string") && (answer === null || typeof answer === "string");
  if (!hasNote || !hasExtras) throw new Error("A feedback note has a column of the wrong type");
  return { id, token, kind: parseKind(kind), message, email, answer };
}

// Counts the attempt in the same statement that checks the limit, so notes sent together can't pass it.
export async function claimAttempt(env: Env, ip: string, now: number): Promise<boolean> {
  const claimed = await env.DB.prepare(
    "INSERT INTO feedback_attempts (ip, attempted_at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM feedback_attempts WHERE ip = ?1 AND attempted_at > ?3) < ?4 RETURNING attempted_at",
  )
    .bind(ip, now, now - HOUR_MS, NOTES_PER_HOUR)
    .first();
  return claimed !== null;
}

export async function deleteOldAttempts(env: Env, now = Date.now()): Promise<void> {
  await env.DB.prepare("DELETE FROM feedback_attempts WHERE attempted_at <= ?").bind(now - HOUR_MS).run();
}

export async function saveNote(env: Env, note: NewNote, now: number): Promise<string> {
  const token = randomToken();
  await env.DB.prepare("INSERT INTO feedback_notes (token, kind, message, email, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(token, note.kind, note.message, note.email, now)
    .run();
  return token;
}

export async function findRecentNote(env: Env, token: string, now: number): Promise<SentNote | null> {
  const row = await env.DB.prepare("SELECT id, token, kind, message, email, answer FROM feedback_notes WHERE token = ? AND created_at > ?")
    .bind(token, now - FOLLOW_UP_MS)
    .first();
  return row ? parseStoredNote(row) : null;
}

export async function saveAnswer(env: Env, { token, answer }: ParsedAnswer, now: number): Promise<void> {
  await env.DB.prepare("UPDATE feedback_notes SET answer = ? WHERE token = ? AND answer IS NULL AND created_at > ?")
    .bind(answer, token, now - FOLLOW_UP_MS)
    .run();
}

// At most one email an hour, so a flood of notes can't use up the emails that sign-in needs.
export async function notesToEmail(env: Env, now: number): Promise<StoredNote[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, token, kind, message, email, answer FROM feedback_notes WHERE emailed_at IS NULL AND (answer IS NOT NULL OR created_at <= ?1) AND NOT EXISTS (SELECT 1 FROM feedback_notes WHERE emailed_at > ?2) ORDER BY id LIMIT ?3",
  )
    .bind(now - FOLLOW_UP_MS, now - HOUR_MS, NOTES_PER_EMAIL)
    .all();
  return results.map(parseStoredNote);
}

export async function markEmailed(env: Env, notes: StoredNote[], now: number): Promise<void> {
  const ids = JSON.stringify(notes.map((note) => note.id));
  await env.DB.prepare("UPDATE feedback_notes SET emailed_at = ? WHERE id IN (SELECT value FROM json_each(?))").bind(now, ids).run();
}
