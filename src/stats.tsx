import { formatCount, photoCount } from "./core/html";

export type EventStats = {
  guests: number;
  counted: number;
  photos: number;
  likes: number;
  comments: number;
  top: { name: string; photos: number }[];
  hours: number[];
  medianFirstUploadMs: number | null;
  failedUploads: number;
};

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

function formatDelay(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

function shortDelay(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.round(seconds / 60)}m`;
}

function StatTile({ id, value, label, sentence, hint }: { id: string; value: number | string; label: string; sentence?: string; hint?: string }) {
  return (
    <div class="tile" role={sentence ? "group" : undefined} aria-label={sentence}>
      <span class="tile-number">
        <span id={id}>{typeof value === "number" ? formatCount(value) : value}</span>
      </span>
      <span class="tile-label">{label}</span>
      {hint ? <span class="tile-hint">{hint}</span> : null}
    </div>
  );
}

export function StatsCard({ stats, justMe }: { stats: EventStats; justMe: boolean }) {
  const max = Math.max(1, ...stats.hours);
  const hasUploads = stats.hours.some((n) => n > 0);
  return (
    <div class="card stats" id="stats">
      <h2 class="section-label">Stats</h2>
      <div class="tiles">
        <StatTile id="stat-guests" value={stats.guests} label={justMe ? "Visitors" : "Guests"} />
        <StatTile id="stat-photos" value={stats.photos} label="Photos" />
        <StatTile id="stat-likes" value={stats.likes} label="Likes" />
        <StatTile id="stat-comments" value={stats.comments} label="Comments" />
        {justMe ? null : (
          <>
            <StatTile
              id="stat-first-upload"
              value={stats.medianFirstUploadMs === null ? "–" : shortDelay(stats.medianFirstUploadMs)}
              label="Typical first upload"
              hint="Median time from opening the link to the first photo"
              sentence={`Typical time to first upload: ${stats.medianFirstUploadMs === null ? "No uploads yet" : formatDelay(stats.medianFirstUploadMs)}`}
            />
            <StatTile id="stat-failed-uploads" value={stats.failedUploads} label="Failed uploads" hint="Photos guests tried to upload that did not go through" sentence={`Failed uploads: ${formatCount(stats.failedUploads)}`} />
          </>
        )}
      </div>
      {stats.top.length ? (
        <>
          <p class="note">Top contributors</p>
          <ol class="top">
            {stats.top.map((t) => (
              <li>
                {t.name} · {photoCount(t.photos)}
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <p class="note">Uploads by hour of day</p>
      <div class="chart">
      {hasUploads ? null : <p class="chart-empty">Charts fill in as guests upload.</p>}
      <svg class="hours" viewBox="0 0 240 40" width="100%" height="96" preserveAspectRatio="none" aria-label="Uploads by hour of day" style="color:var(--accent)">
        {stats.hours.map((n, hour) => {
          const h = Math.round((n / max) * 40);
          const label = `${String(hour).padStart(2, "0")}:00: ${photoCount(n)}`;
          return (
            <>
              <rect class="fill" x={hour * 10 + 1} y={40 - h} width="8" height={h} fill="currentColor" />
              <rect class="bar" tabindex="0" x={hour * 10} y="0" width="10" height="40" fill="transparent" data-label={label} data-utc-count={n}>
                <title>{label}</title>
              </rect>
            </>
          );
        })}
      </svg>
      </div>
      <div class="hour-axis" aria-hidden="true">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
      <p class="note" id="hour-readout" aria-live="polite">
        Tap or hover a bar to see its count.
      </p>
    </div>
  );
}
