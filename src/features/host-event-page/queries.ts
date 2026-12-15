import type { OwnedEvent } from "../../core/host-session";
import type { PendingPhoto, ReportedPhoto } from "../photo-review";
import type { InvitesRow, PhotosRow } from "../../core/db-rows.generated";

export type PageData = { lastPhotoAt: number | null; pending: PendingPhoto[]; held: PendingPhoto[]; reported: ReportedPhoto[]; invited: string[] };

export async function loadPageData(env: Env, event: OwnedEvent): Promise<PageData> {
  const latest = await env.DB.prepare("SELECT MAX(created_at) AS at FROM photos WHERE event_id = ? AND approved = 1").bind(event.id).first<{ at: number | null }>();
  const pending = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
  const held = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND held = 1 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
  const reported = (
    await env.DB.prepare(
      "SELECT photos.id, photos.guest_name, COUNT(*) AS reports FROM photo_reports JOIN photos ON photos.id = photo_reports.photo_id WHERE photos.event_id = ? AND photo_reports.resolved_at IS NULL GROUP BY photos.id ORDER BY MIN(photo_reports.created_at)",
    )
      .bind(event.id)
      .all<ReportedPhoto>()
  ).results;
  const invited = event.invite_only
    ? (await env.DB.prepare("SELECT email FROM invites WHERE event_id = ? ORDER BY created_at, email").bind(event.id).all<Pick<InvitesRow, "email">>()).results.map((i) => i.email)
    : [];
  return { lastPhotoAt: latest?.at ?? null, pending, held, reported, invited };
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
