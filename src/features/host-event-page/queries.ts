import type { OwnedEvent } from "../../core/host-session";
import type { PendingPhoto, ReportedPhoto } from "../photo-review";
import type { PhotosRow } from "../../core/db-rows.generated";

export type PageData = { lastPhotoAt: number | null; pending: PendingPhoto[]; held: PendingPhoto[]; reported: ReportedPhoto[]; partResults: D1Result[] };

export async function loadPageData(env: Env, event: OwnedEvent, partStatements: D1PreparedStatement[]): Promise<PageData> {
  const [latest, pending, held, reported, ...partResults] = await env.DB.batch([
    env.DB.prepare("SELECT MAX(created_at) AS at FROM photos WHERE event_id = ? AND approved = 1").bind(event.id),
    env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id),
    env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND held = 1 ORDER BY created_at, rowid").bind(event.id),
    env.DB.prepare(
      "SELECT photos.id, photos.guest_name, COUNT(*) AS reports FROM photo_reports JOIN photos ON photos.id = photo_reports.photo_id WHERE photos.event_id = ? AND photo_reports.resolved_at IS NULL GROUP BY photos.id ORDER BY MIN(photo_reports.created_at)",
    ).bind(event.id),
    ...partStatements,
  ]);
  if (!latest || !pending || !held || !reported) throw new Error("D1 batch returned fewer results than statements");
  return {
    lastPhotoAt: lastPhotoAt(latest),
    pending: pending.results.map(toPendingPhoto),
    held: held.results.map(toPendingPhoto),
    reported: reported.results.map(toReportedPhoto),
    partResults,
  };
}

function lastPhotoAt(result: D1Result): number | null {
  const row = result.results[0];
  const at = typeof row === "object" && row !== null && "at" in row ? row.at : undefined;
  if (at === null || typeof at === "number") return at;
  throw new Error("The time of the last photo is missing");
}

function toPendingPhoto(row: unknown): PendingPhoto {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "guest_name" in row;
  if (!hasColumns) throw new Error("A photo row for review is missing a column");
  const { id, guest_name } = row;
  const hasTypes = typeof id === "string" && typeof guest_name === "string";
  if (!hasTypes) throw new Error("A photo row for review has a column of the wrong type");
  return { id, guest_name };
}

function toReportedPhoto(row: unknown): ReportedPhoto {
  const reports = typeof row === "object" && row !== null && "reports" in row ? row.reports : null;
  if (typeof reports !== "number") throw new Error("A reported photo row has no count of reports");
  return { ...toPendingPhoto(row), reports };
}

export async function coverPhotoIds(env: Env, eventId: number, limit: number, offset: number): Promise<string[]> {
  const rows = (
    await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 AND held = 0 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?")
      .bind(eventId, limit, offset)
      .all<Pick<PhotosRow, "id">>()
  ).results;
  return rows.map((row) => row.id);
}

export async function saveFaces(env: Env, eventId: number, enabled: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ?").bind(enabled, eventId).run();
}

export async function saveJustMe(env: Env, eventId: number, justMe: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET just_me = ? WHERE id = ?").bind(justMe, eventId).run();
}

export async function saveApproval(env: Env, eventId: number, required: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET approval_required = ? WHERE id = ?").bind(required, eventId).run();
}

export async function saveDetails(env: Env, eventId: number, name: string, date: string): Promise<void> {
  await env.DB.prepare("UPDATE events SET name = ?, event_date = ? WHERE id = ?").bind(name, date, eventId).run();
}

export async function saveChecklist(env: Env, eventId: number, done: string): Promise<void> {
  await env.DB.prepare("UPDATE events SET checklist_done = ? WHERE id = ?").bind(done, eventId).run();
}

export async function saveWelcome(env: Env, eventId: number, note: string | null, signature: string | null, cover: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE events SET welcome_note = ?, welcome_signature = ?, cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id)
    WHERE id = ?`,
  )
    .bind(note, signature, cover, eventId)
    .run();
}

export async function clearPassword(env: Env, eventId: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET password_hash = NULL, password_salt = NULL, password_version = password_version + 1 WHERE id = ?")
    .bind(eventId)
    .run();
}

export async function savePassword(env: Env, eventId: number, hash: string, salt: string): Promise<void> {
  await env.DB.prepare("UPDATE events SET password_hash = ?, password_salt = ?, password_version = password_version + 1 WHERE id = ?")
    .bind(hash, salt, eventId)
    .run();
}

export async function replaceShareToken(env: Env, eventId: number, token: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(token, eventId),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id = ?").bind(eventId),
  ]);
}
