import type { EventRow } from "./core/event";
import { formatEventDate } from "./core/html";
import type { JoinDetails } from "./core/join-screen";
import { isRevealed, loadReveal } from "./reveal";

// The guest's own photos always count; everyone's only once revealed.
export async function loadJoinDetails(env: Env, event: EventRow, guestId: string): Promise<JoinDetails> {
  const everyone = isRevealed(await loadReveal(env, event.id));
  const isVisible = "((approved = 1 AND held = 0 AND ?1 = 1) OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
  const row = await env.DB.prepare(
    `SELECT welcome_note AS note,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND ${isVisible}) AS photos,
      (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND ${isVisible}) AS cover
    FROM events WHERE id = ?3`,
  )
    .bind(everyone ? 1 : 0, guestId, event.id)
    .first<{ photos: number; cover: string | null; note: string | null }>();
  const cover = row?.cover ? `/e/${event.share_token}/photos/${row.cover}/display` : null;
  return { date: formatEventDate(event.event_date), photos: row?.photos ?? 0, cover, note: row?.note ?? null };
}
