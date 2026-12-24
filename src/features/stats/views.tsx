import { formatCount, photoCount } from "../../core/html";

export type EventCounts = {
  guests: number;
  counted: number;
  photos: number;
};

export type EventStats = EventCounts & {
  likes: number;
  comments: number;
  top: { name: string; photos: number }[];
  hours: number[];
  medianFirstUploadMs: number | null;
  failedUploads: number;
};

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

export function StatsCard({ stats, justMe, hasLikes, hasComments }: { stats: EventStats; justMe: boolean; hasLikes: boolean; hasComments: boolean }) {
  const max = Math.max(1, ...stats.hours);
  const hasUploads = stats.hours.some((n) => n > 0);
  return (
    <div class="card stats" id="stats">
      <h2 class="section-label">Stats</h2>
      <div class="tiles">
        <StatTile id="stat-guests" value={stats.guests} label={justMe ? "Visitors" : "Guests"} />
        <StatTile id="stat-photos" value={stats.photos} label="Photos" />
        {hasLikes ? <StatTile id="stat-likes" value={stats.likes} label="Likes" /> : null}
        {hasComments ? <StatTile id="stat-comments" value={stats.comments} label="Comments" /> : null}
        {justMe ? null : (
          <>
            <StatTile
              id="stat-first-upload"
              value={stats.medianFirstUploadMs === null ? "–" : shortDelay(stats.medianFirstUploadMs)}
              label="Typical first upload"
              hint="How long guests usually take to add their first photo"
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
                <bdi>{t.name}</bdi> · <span class="count">{photoCount(t.photos)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <p class="note">Uploads by hour of day</p>
      <div class="chart">
      {hasUploads ? null : <p class="chart-empty">Charts fill in as guests upload.</p>}
      <svg class="hours" viewBox="0 0 240 40" width="100%" height="96" preserveAspectRatio="none" aria-label="Uploads by hour of day" >
        {stats.hours.map((n, hour) => {
          const h = Math.round((n / max) * 40);
          const label = `${String(hour).padStart(2, "0")}:00: ${photoCount(n)}`;
          return (
            <>
              <rect class="fill" x={hour * 10 + 3} y={40 - h} width="4" height={h} fill="currentColor" />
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
        {hasUploads ? "Tap or hover a bar to see its count." : null}
      </p>
    </div>
  );
}
