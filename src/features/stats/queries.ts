import { IS_PHOTO_SQL } from "../../core/photos";
import type { EventCounts, EventStats } from "./views";

function toNumber(value: unknown): number {
  if (typeof value !== "number") throw new Error("A number is missing from the event's stats");
  return value;
}

// What every page of a host's event shows. The likes, comments and upload times that eventStats adds cost far more reads.
export function eventCountsStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT COUNT(DISTINCT guest_name) AS guests, COUNT(*) AS photos, (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) AS counted
    FROM photos WHERE event_id = ?1 AND approved = 1 AND ${IS_PHOTO_SQL}`,
  ).bind(eventId);
}

export function eventCounts(result: D1Result): EventCounts {
  const row = Object(result.results[0]);
  return { guests: toNumber(row.guests), counted: toNumber(row.counted), photos: toNumber(row.photos) };
}

export async function eventStats(env: Env, eventId: number): Promise<EventStats> {
  const [totals, top, perHour, firstUploads, failures] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT COUNT(DISTINCT guest_name) AS guests, COUNT(*) AS photos,
        (SELECT COUNT(*) FROM guest_likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1 AND ${IS_PHOTO_SQL}))
          + (SELECT COUNT(*) FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1 AND ${IS_PHOTO_SQL})) AS likes,
        (SELECT COUNT(*) FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1 AND ${IS_PHOTO_SQL})) AS comments,
        (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) AS counted
      FROM photos WHERE event_id = ?1 AND approved = 1 AND ${IS_PHOTO_SQL}`,
    ).bind(eventId),
    env.DB.prepare(`SELECT guest_name AS name, COUNT(*) AS photos FROM photos WHERE event_id = ? AND approved = 1 AND ${IS_PHOTO_SQL} GROUP BY guest_name ORDER BY photos DESC, name LIMIT 5`).bind(eventId),
    env.DB.prepare(`SELECT (created_at / 3600000) % 24 AS hour, COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 AND ${IS_PHOTO_SQL} GROUP BY hour`).bind(eventId),
    env.DB.prepare(
      `SELECT MIN(photos.created_at) - guest_opens.opened_at AS delay FROM guest_opens
      JOIN photos ON photos.event_id = guest_opens.event_id AND photos.guest_id = guest_opens.guest_id AND ${IS_PHOTO_SQL}
      WHERE guest_opens.event_id = ? GROUP BY guest_opens.guest_id ORDER BY delay`,
    ).bind(eventId),
    env.DB.prepare("SELECT COUNT(*) AS n FROM upload_failures WHERE event_id = ?").bind(eventId),
  ]);
  const total = totals?.results[0];
  if (!total || !top || !perHour || !firstUploads || !failures) throw new Error("D1 batch returned fewer results than statements");
  const hours = new Array<number>(24).fill(0);
  for (const row of perHour.results) hours[toNumber(row.hour)] = toNumber(row.n);
  const delays = firstUploads.results.map((row) => Math.max(0, toNumber(row.delay)));
  const middle = Math.floor(delays.length / 2);
  const median = delays.length % 2 === 1 ? (delays[middle] ?? 0) : ((delays[middle - 1] ?? 0) + (delays[middle] ?? 0)) / 2;
  return {
    guests: toNumber(total.guests),
    counted: toNumber(total.counted),
    photos: toNumber(total.photos),
    likes: toNumber(total.likes),
    comments: toNumber(total.comments),
    top: top.results.map((row) => ({ name: String(row.name), photos: toNumber(row.photos) })),
    hours,
    medianFirstUploadMs: delays.length ? median : null,
    failedUploads: toNumber(failures.results[0]?.n),
  };
}
