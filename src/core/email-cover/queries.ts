import type { EmailCover, PhotoSize } from "../email";
import { SHARE_ORIGIN } from "../html";
import { isRevealed, parseReveal, SHARED_SQL } from "../reveal";

type CoverRow = { id: string; share_token: string; reveal_mode: string; reveal_at: number | null; size: PhotoSize | null };

// Photos from before sizes were stored have none.
function parseSize(width: unknown, height: unknown): PhotoSize | null {
  const isKnown = typeof width === "number" && typeof height === "number" && width > 0 && height > 0;
  return isKnown ? { width, height } : null;
}

function parseCover(row: Record<string, unknown>): CoverRow {
  const { id, share_token, reveal_mode, reveal_at, width, height } = row;
  const isTimeOrNone = reveal_at === null || typeof reveal_at === "number";
  if (typeof id !== "string" || typeof share_token !== "string" || typeof reveal_mode !== "string" || !isTimeOrNone) throw new Error("A cover photo row is malformed");
  return { id, share_token, reveal_mode, reveal_at, size: parseSize(width, height) };
}

// Mail apps load images without cookies, so only a photo anyone with the event's link may see. A company's emails keep their own header.
async function readCover(env: Env, eventId: number, now: number): Promise<EmailCover | null> {
  const row = await env.DB.prepare(
    `SELECT photos.id, share_token, reveal_mode, reveal_at, width, height FROM events JOIN photos ON photos.id = cover_photo_id AND photos.event_id = events.id
     WHERE events.id = ? AND site_id IS NULL AND password_hash IS NULL AND invite_only = 0 AND ${SHARED_SQL}`,
  )
    .bind(eventId)
    .first();
  if (!row) return null;
  const { id, share_token, size, ...reveal } = parseCover(row);
  if (size === null || !isRevealed(parseReveal(reveal), now)) return null;
  return { id, url: `${SHARE_ORIGIN}/e/${share_token}/photos/${id}/display`, size };
}

// A missing picture never costs anyone an email, so a lookup that fails is logged and the email goes without one.
export async function findEmailCover(env: Env, eventId: number, now = Date.now()): Promise<EmailCover | null> {
  try {
    return await readCover(env, eventId, now);
  } catch (error) {
    console.error(`email cover for event ${eventId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return null;
  }
}
