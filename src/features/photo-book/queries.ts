import type { Reactions } from "../../core/event";
import { LIKE_COUNT_SQL } from "../../core/photos";
import { approvedVisibleSql } from "../../core/reveal";
import type { BookPhoto } from "./chapters";

export type BookViewer = { guestId: string | null; seesEveryone: boolean };

function toBookPhoto(row: unknown): BookPhoto {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "guest" in row && "taken_at" in row && "likes" in row && "comments" in row && "starred" in row && "width" in row && "height" in row;
  if (!hasColumns) throw new Error("An album photo row is missing a column");
  const { id, guest, taken_at: takenAt, likes, comments, starred, width, height } = row;
  const isNumberOrNull = (value: unknown): value is number | null => value === null || typeof value === "number";
  const hasTypes = typeof id === "string" && typeof guest === "string" && isNumberOrNull(takenAt) && typeof likes === "number" && typeof comments === "number" && isNumberOrNull(width) && isNumberOrNull(height);
  if (!hasTypes) throw new Error("An album photo row has a column of the wrong type");
  return { id, guest, takenAt, likes, comments, isStarred: starred === 1, width, height };
}

// The photos this viewer could already open, oldest first.
export async function loadBookPhotos(env: Env, eventId: number, viewer: BookViewer, reactions: Reactions): Promise<BookPhoto[]> {
  const rows = await env.DB.prepare(
    `SELECT id, guest_name AS guest, taken_at, width, height, starred_at IS NOT NULL AS starred,
      CASE WHEN ?4 = 1 THEN ${LIKE_COUNT_SQL} ELSE 0 END AS likes,
      CASE WHEN ?5 = 1 THEN (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) ELSE 0 END AS comments
    FROM photos WHERE event_id = ?1 AND ${approvedVisibleSql("?2", "?3")} ORDER BY COALESCE(taken_at, created_at), rowid`,
  )
    .bind(eventId, viewer.seesEveryone ? 1 : 0, viewer.guestId, reactions.likes ? 1 : 0, reactions.comments ? 1 : 0)
    .all();
  return rows.results.map(toBookPhoto);
}

export async function loadCoverId(env: Env, eventId: number): Promise<string | null> {
  const row = await env.DB.prepare("SELECT cover_photo_id FROM events WHERE id = ?").bind(eventId).first();
  return typeof row?.cover_photo_id === "string" ? row.cover_photo_id : null;
}
