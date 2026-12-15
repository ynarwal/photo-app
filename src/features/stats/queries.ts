import type { EventStats } from "./views";

export async function eventStats(env: Env, eventId: number): Promise<EventStats> {
  const totals = await env.DB.prepare(
    `SELECT COUNT(DISTINCT guest_name) AS guests, COUNT(*) AS photos,
      (SELECT COUNT(*) FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1)) AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1)) AS comments,
      (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) AS counted
    FROM photos WHERE event_id = ?1 AND approved = 1`,
  )
    .bind(eventId)
    .first<{ guests: number; counted: number; photos: number; likes: number; comments: number }>();
  const top = (
    await env.DB.prepare("SELECT guest_name AS name, COUNT(*) AS photos FROM photos WHERE event_id = ? AND approved = 1 GROUP BY guest_name ORDER BY photos DESC, name LIMIT 5")
      .bind(eventId)
      .all<{ name: string; photos: number }>()
  ).results;
  const perHour = (
    await env.DB.prepare("SELECT (created_at / 3600000) % 24 AS hour, COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 GROUP BY hour")
      .bind(eventId)
      .all<{ hour: number; n: number }>()
  ).results;
  const hours = new Array<number>(24).fill(0);
  for (const row of perHour) hours[row.hour] = row.n;
  const delays = (
    await env.DB.prepare(
      `SELECT MIN(photos.created_at) - guest_opens.opened_at AS delay FROM guest_opens
      JOIN photos ON photos.event_id = guest_opens.event_id AND photos.guest_id = guest_opens.guest_id
      WHERE guest_opens.event_id = ? GROUP BY guest_opens.guest_id ORDER BY delay`,
    )
      .bind(eventId)
      .all<{ delay: number }>()
  ).results.map((r) => Math.max(0, r.delay));
  const middle = Math.floor(delays.length / 2);
  const median = delays.length % 2 === 1 ? delays[middle]! : ((delays[middle - 1] ?? 0) + (delays[middle] ?? 0)) / 2;
  const failures = await env.DB.prepare("SELECT COUNT(*) AS n FROM upload_failures WHERE event_id = ?").bind(eventId).first<{ n: number }>();
  return { ...totals!, top, hours, medianFirstUploadMs: delays.length ? median : null, failedUploads: failures!.n };
}
