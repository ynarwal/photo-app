import type { OwnedEvent } from "../../core/host-session";
import { keepForNewDates } from "../expiry";
import type { EventDates } from "../host-home";
import type { EventsRow, PhotosRow } from "../../core/db-rows.generated";
import { endDownloadLinks } from "../../core/queries";
import { IS_PHOTO_SQL } from "../../core/photos";
import { SHARED_SQL } from "../../core/reveal";
import { eventCounts, eventCountsStatement, type EventCounts } from "../stats";

export type PageData = { lastPhotoAt: number | null; counts: EventCounts; storedPhotos: number; partResults: D1Result[] };

export async function loadPageData(env: Env, event: OwnedEvent, partStatements: D1PreparedStatement[]): Promise<PageData> {
  const [latest, counts, stored, ...partResults] = await env.DB.batch([
    env.DB.prepare(`SELECT MAX(created_at) AS at FROM photos WHERE event_id = ? AND approved = 1 AND ${IS_PHOTO_SQL}`).bind(event.id),
    eventCountsStatement(env, event.id),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND ${IS_PHOTO_SQL}`).bind(event.id),
    ...partStatements,
  ]);
  if (!latest || !counts || !stored) throw new Error("D1 batch returned fewer results than statements");
  return { lastPhotoAt: lastPhotoAt(latest), counts: eventCounts(counts), storedPhotos: storedPhotos(stored), partResults };
}

function storedPhotos(result: D1Result): number {
  const { n } = Object(result.results[0]);
  if (typeof n !== "number") throw new Error("The count of the event's photos is missing");
  return n;
}

function lastPhotoAt(result: D1Result): number | null {
  const row = result.results[0];
  const at = typeof row === "object" && row !== null && "at" in row ? row.at : undefined;
  if (at === null || typeof at === "number") return at;
  throw new Error("The time of the last photo is missing");
}

export async function coverPhotoChoices(env: Env, eventId: number, limit: number, offset: number): Promise<Pick<PhotosRow, "id" | "guest_name">[]> {
  return (
    await env.DB.prepare(`SELECT id, guest_name FROM photos WHERE event_id = ? AND ${SHARED_SQL} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
      .bind(eventId, limit, offset)
      .all<Pick<PhotosRow, "id" | "guest_name">>()
  ).results;
}

export async function saveLikesEnabled(env: Env, eventId: number, enabled: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET likes_enabled = ? WHERE id = ?").bind(enabled, eventId).run();
}

export async function saveCommentsEnabled(env: Env, eventId: number, enabled: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET comments_enabled = ? WHERE id = ?").bind(enabled, eventId).run();
}

export async function saveJustMe(env: Env, eventId: number, justMe: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET just_me = ? WHERE id = ?").bind(justMe, eventId).run();
}

export async function saveApproval(env: Env, eventId: number, required: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET approval_required = ? WHERE id = ?").bind(required, eventId).run();
}

// Moving the event's last day to one still to come means the morning-after and recap emails went out too early,
// so they are sent again after the new one.
// New dates also take the host's time zone, when one was found; the old one stays otherwise.
// Answers the event's expiry after the save, which new dates may have moved.
export async function saveDetails(env: Env, eventId: number, name: string, { date, endDate }: EventDates, timeZone: string | null): Promise<number | null> {
  const lastDay = endDate ?? date;
  const results = await env.DB.batch<Pick<EventsRow, "expires_at">>([
    env.DB.prepare("UPDATE digest_subscribers SET recap_sent_at = NULL WHERE event_id = ?1 AND (SELECT COALESCE(end_date, event_date) FROM events WHERE id = ?1) IS NOT ?2 AND ?2 >= date('now')").bind(eventId, lastDay),
    env.DB.prepare("UPDATE events SET summary_sent_at = NULL WHERE id = ?1 AND COALESCE(end_date, event_date) IS NOT ?2 AND ?2 >= date('now')").bind(eventId, lastDay),
    keepForNewDates(env, eventId, { date, endDate }),
    env.DB.prepare("UPDATE events SET name = ?1, event_date = ?2, end_date = ?3, time_zone = CASE WHEN event_date IS NOT ?2 OR end_date IS NOT ?3 THEN COALESCE(?4, time_zone) ELSE time_zone END WHERE id = ?5")
      .bind(name, date, endDate, timeZone, eventId),
    env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(eventId),
  ]);
  return results[4]?.results[0]?.expires_at ?? null;
}

export async function saveChecklist(env: Env, eventId: number, done: string): Promise<void> {
  await env.DB.prepare("UPDATE events SET checklist_done = ? WHERE id = ?").bind(done, eventId).run();
}

export async function saveNote(env: Env, eventId: number, note: string | null, signature: string | null): Promise<void> {
  await env.DB.prepare("UPDATE events SET welcome_note = ?, welcome_signature = ? WHERE id = ?").bind(note, signature, eventId).run();
}

export async function saveCover(env: Env, eventId: number, cover: string): Promise<void> {
  await env.DB.prepare("UPDATE events SET cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id) WHERE id = ?").bind(cover, eventId).run();
}

export async function clearPassword(env: Env, eventId: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET password_hash = NULL, password_salt = NULL, password_version = password_version + 1 WHERE id = ?")
    .bind(eventId)
    .run();
}

export async function savePassword(env: Env, eventId: number, hash: string, salt: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE events SET password_hash = ?, password_salt = ?, password_version = password_version + 1 WHERE id = ?").bind(hash, salt, eventId),
    ...endDownloadLinks(env, eventId),
  ]);
}

export async function replaceShareToken(env: Env, eventId: number, token: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(token, eventId),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id = ?").bind(eventId),
    ...endDownloadLinks(env, eventId),
  ]);
}
