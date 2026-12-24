import { env } from "cloudflare:test";
import { guestIdSetCookie } from "../src/core/event";
import { hashToken } from "../src/core/host-session";

export const PHOTOS = 1000;
export const GUESTS = 20;
export const LIKES_PER_PHOTO = 5;

const numbers = (count: number) => `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${count - 1})`;
const GUEST = "printf('%08x-0000-4000-8000-000000000000', i % 20)";

export type LargeEvent = { id: number; token: string; hostCookie: string; guestCookie: string };

// One event with 1,000 approved photos by 20 guests, five likes and one comment on each.
export async function largeEvent(settings = "plan = 'guests_100'"): Promise<LargeEvent> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const session = crypto.randomUUID();
  const email = `${token}@example.com`;
  const now = Date.now();
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Big day', '2026-06-01', ?, ?) RETURNING id").bind(email, token, now).first<{ id: number }>();
  if (!event) throw new Error("The event was not added");
  const { id } = event;
  await env.DB.batch([
    env.DB.prepare(`UPDATE events SET ${settings} WHERE id = ?`).bind(id),
    env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, now + 60_000),
    env.DB.prepare(`${numbers(PHOTOS)} INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, content_hash) SELECT ?3 || i, ?1, 'Guest ' || (i % ${GUESTS}), ${GUEST}, 'image/jpeg', ?2 - i * 1000, 'hash-' || i FROM n`).bind(id, now, `${id}-`),
    env.DB.prepare(`${numbers(LIKES_PER_PHOTO)} INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) SELECT photos.id, 'liker-' || i, 'Liker', 1 FROM photos JOIN n WHERE event_id = ?`).bind(id),
    env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) SELECT id, 'Ann', 'Lovely', 1 FROM photos WHERE event_id = ?").bind(id),
    env.DB.prepare(`${numbers(GUESTS)} INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ?, ${GUEST}, 1 FROM n`).bind(id),
  ]);
  const guestCookie = `guest_name=Zoe; ${guestIdSetCookie(token, "00000003-0000-4000-8000-000000000000").split(";")[0]}`;
  return { id, token, hostCookie: `session=${session}`, guestCookie };
}
