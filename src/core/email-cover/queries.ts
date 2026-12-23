import { SHARE_ORIGIN } from "../html";
import { isRevealed, parseReveal, SHARED_SQL } from "../reveal";

export type EmailCover = { id: string; url: string };
type CoverRow = { id: string; share_token: string; reveal_mode: string; reveal_at: number | null };

function parseCover(row: Record<string, unknown>): CoverRow {
  const { id, share_token, reveal_mode, reveal_at } = row;
  const isTimeOrNone = reveal_at === null || typeof reveal_at === "number";
  if (typeof id !== "string" || typeof share_token !== "string" || typeof reveal_mode !== "string" || !isTimeOrNone) throw new Error("A cover photo row is malformed");
  return { id, share_token, reveal_mode, reveal_at };
}

// Mail apps load images without cookies, so only a photo anyone with the event's link may see. A company's emails keep their own header.
export async function findEmailCover(env: Env, eventId: number, now = Date.now()): Promise<EmailCover | null> {
  const row = await env.DB.prepare(
    `SELECT photos.id, share_token, reveal_mode, reveal_at FROM events JOIN photos ON photos.id = cover_photo_id AND photos.event_id = events.id
     WHERE events.id = ? AND site_id IS NULL AND password_hash IS NULL AND invite_only = 0 AND ${SHARED_SQL}`,
  )
    .bind(eventId)
    .first();
  if (!row) return null;
  const { id, share_token, ...reveal } = parseCover(row);
  if (!isRevealed(parseReveal(reveal), now)) return null;
  return { id, url: `${SHARE_ORIGIN}/e/${share_token}/photos/${id}/display` };
}
