import { isFlag } from "../ai-check";
import type { HeldPhoto, PendingPhoto, ReportedPhoto } from "./views";

export type ReviewLists = { pending: PendingPhoto[]; held: HeldPhoto[]; reported: ReportedPhoto[] };
type ListName = keyof ReviewLists;

// One statement for the host page's batch: each row says which list it belongs to, in that list's order.
// CROSS JOIN makes SQLite start from the few open reports instead of every photo in the event.
export function reviewListsStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT 'pending' AS list, id, guest_name, duration_ms, flag, 0 AS reports, created_at AS at, rowid AS seq FROM photos WHERE event_id = ?1 AND approved = 0
    UNION ALL
    SELECT 'held', id, guest_name, duration_ms, NULL, 0, created_at, rowid FROM photos WHERE event_id = ?1 AND held = 1
    UNION ALL
    SELECT 'reported', photos.id, photos.guest_name, photos.duration_ms, NULL, COUNT(*), MIN(photo_reports.created_at), 0
      FROM photo_reports CROSS JOIN photos ON photos.id = photo_reports.photo_id
      WHERE photos.event_id = ?1 AND photo_reports.resolved_at IS NULL GROUP BY photos.id
    ORDER BY at, seq`,
  ).bind(eventId);
}

function toRow(row: unknown): PendingPhoto & ReportedPhoto & { list: ListName } {
  const hasColumns = typeof row === "object" && row !== null && "list" in row && "id" in row && "guest_name" in row && "duration_ms" in row && "flag" in row && "reports" in row;
  if (!hasColumns) throw new Error("A photo row for review is missing a column");
  const { list, id, guest_name, duration_ms, flag, reports } = row;
  const isList = list === "pending" || list === "held" || list === "reported";
  const hasTypes = isList && typeof id === "string" && typeof guest_name === "string" && (duration_ms === null || typeof duration_ms === "number") && typeof reports === "number" && (flag === null || isFlag(flag));
  if (!hasTypes) throw new Error("A photo row for review has a column of the wrong type");
  return { list, id, guest_name, duration_ms, flag, reports };
}

export function reviewLists(result: D1Result): ReviewLists {
  const lists: ReviewLists = { pending: [], held: [], reported: [] };
  for (const { list, id, guest_name, duration_ms, flag, reports } of result.results.map(toRow)) {
    if (list === "reported") lists.reported.push({ id, guest_name, duration_ms, reports });
    else if (list === "held") lists.held.push({ id, guest_name, duration_ms });
    else lists.pending.push({ id, guest_name, duration_ms, flag });
  }
  return lists;
}

export async function approvePhoto(env: Env, eventId: number, photoId: string): Promise<number> {
  const approved = await env.DB.prepare("UPDATE photos SET approved = 1, shared_at = unixepoch() * 1000 WHERE event_id = ? AND approved = 0 AND id = ?").bind(eventId, photoId).run();
  return approved.meta.changes;
}

// Leaves out photos flagged for what they show: the host approves those one at a time.
export async function approveAll(env: Env, eventId: number, photos: "all" | string[]): Promise<void> {
  const ids = photos === "all" ? null : JSON.stringify(photos);
  await env.DB.prepare(
    "UPDATE photos SET approved = 1, shared_at = unixepoch() * 1000 WHERE event_id = ?1 AND approved = 0 AND (flag IS NULL OR flag = 'unchecked') AND (?2 IS NULL OR id IN (SELECT value FROM json_each(?2)))",
  )
    .bind(eventId, ids)
    .run();
}

export async function isPending(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const pending = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND approved = 0").bind(photoId, eventId).first();
  return pending !== null;
}

export async function resolveReports(env: Env, eventId: number, photoId: string): Promise<number> {
  const kept = await env.DB.prepare(
    "UPDATE photo_reports SET resolved_at = ? WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?) AND resolved_at IS NULL",
  )
    .bind(Date.now(), photoId, eventId)
    .run();
  return kept.meta.changes;
}
