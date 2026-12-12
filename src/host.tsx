import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import { FROM_ADDRESS, sessionEmail, randomToken } from "./auth";
import { HOST_MANIFEST_PATH, SHARE_ORIGIN, badRequest, formatEventDate, installHead, notFound, photoCount, qrSvg } from "./html";
import { clientScriptUrl } from "./client-scripts";
import { Layout, renderPage, SheetHeader } from "./layout";
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, newShareToken } from "./access";
import { EVENT_COLUMNS, EVENT_LIFETIME_MS, daysLeft, downloadLink, type EventRow } from "./expiry";
import { MESSAGES_CSS, MESSAGES_ICON, MessagesSheet, type MessageEvent } from "./messages";
import { CHALLENGE_SECTION_CSS, ChallengeSection, challengeRoute, hostChallenges } from "./challenges";
import { INVITES_PATH_PATTERN, INVITE_ONLY_PATH_PATTERN, INVITE_REMOVE_PATH_PATTERN, addInvite, removeInvite, setInviteOnly } from "./invites";
import { REVEAL_CSS, RevealForm, RevealTime, parseReveal } from "./reveal";
import { WRAPPERS, WRAPPER_CSS, WRAPPER_PATH_PATTERN, WrapperSheet, parseWrapper, setWrapper } from "./wrapper";

export async function removePhoto(env: Env, event: EventRow, id: string): Promise<Response> {
  const [, , , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(event.id, id),
    env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(id, event.id),
  ]);
  if (deleted!.meta.changes === 0) return notFound();
  await env.PHOTOS.delete([`events/${event.id}/${id}/original`, `events/${event.id}/${id}/thumb`, `events/${event.id}/${id}/display`]);
  return new Response(null, { status: 204 });
}

const BACK_ICON =`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`;

function AppBar({ title, right, count, dateline }: { title: string; right?: Child; count?: number; dateline?: string }) {
  return (
    <header class="appbar">
      {right ? null : (
        <a class="back" href="/host" aria-label="Your events">
          {raw(BACK_ICON)}
        </a>
      )}
      <h1>{title}</h1>
      {count === undefined ? null : (
        <span class="counter" role="img" aria-label={photoCount(count)}>
          {String(count).padStart(3, "0")}
        </span>
      )}
      {dateline ? <p class="dateline">{dateline}</p> : null}
      {right}
    </header>
  );
}

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
const PRINT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/></svg>';
const CARDS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>';
const SLIDESHOW_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M10 8.5v5l4-2.5z"/><path d="M8 22h8"/></svg>';
const CAMERA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const QR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h3v3h-3zM20 14v6h-3"/></svg>';
const ZIP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/></svg>';

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}
const WELCOME_PATH_PATTERN = /^\/host\/events\/(\d+)\/welcome$/;
const WELCOME_NOTE_MAX = 280;
const WELCOME_NOTE_NEAR = 250;
const COVER_PHOTOS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cover-photos$/;
const COVER_PAGE_SIZE = 30;
const JUST_ME_PATH_PATTERN = /^\/host\/events\/(\d+)\/just-me$/;
const APPROVAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/approval$/;
const REVIEW_PATH_PATTERN = /^\/host\/events\/(\d+)\/review\/(all|[0-9a-f-]{36})\/(approve|delete)$/;
const DOWNLOAD_LINK_PATH_PATTERN = /^\/host\/events\/(\d+)\/download-link$/;
const HOST_PASSWORD_PATH_PATTERN = /^\/host\/events\/(\d+)\/password$/;
type EventCard = EventRow & { photo_count: number; cover_id: string | null; created_at: number };

function EventRow({ event }: { event: EventCard }) {
  const photos = `${event.photo_count} ${event.photo_count === 1 ? "photo" : "photos"}`;
  const isExpired = event.expires_at <= Date.now();
  return (
    <a class="row" href={`/host/events/${event.id}`}>
      {event.cover_id ? (
        <img class="cover" src={`/e/${event.share_token}/photos/${event.cover_id}/thumb`} style={`border-left: 4px solid ${WRAPPERS[parseWrapper(event.wrapper)].fill}`} alt="" loading="lazy" />
      ) : (
        <span class="cover letter" style={`background: ${WRAPPERS[parseWrapper(event.wrapper)].fill}`} aria-hidden="true">
          {Array.from(event.name)[0]?.toUpperCase() ?? ""}
        </span>
      )}
      <span class="text">
        <strong>{event.name}</strong>
        <small>
          {formatEventDate(event.event_date)} · {photos}
        </small>
        {isExpired ? <small class="stamp">Expired</small> : <small class="left">{daysLeft(event.expires_at).text}</small>}
      </span>
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </a>
  );
}

const CARDS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cards$/;
const CARD_LAYOUTS = { a6: "Cards", tent: "Table tent", a4: "Welcome sign" } as const;
type CardLayout = keyof typeof CARD_LAYOUTS;
const PAPERS = { a4: "A4", letter: "US Letter" } as const;
type Paper = keyof typeof PAPERS;
const PAGE_SIZE: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "A6", tent: "A4 landscape", a4: "A4" },
  letter: { a6: "A6", tent: "letter landscape", a4: "letter" },
};
const PAGE_ASPECT: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "105 / 148", tent: "297 / 210", a4: "210 / 297" },
  letter: { a6: "105 / 148", tent: "11 / 8.5", a4: "8.5 / 11" },
};
const SHORT_LINK_TOKEN_CHARS = 6;
const LONG_NAME_CHARS = 32;

type KitEvent = EventRow & { just_me: number; protected: number; invite_only: number };

function isCardLayout(value: string | null): value is CardLayout {
  return value !== null && Object.hasOwn(CARD_LAYOUTS, value);
}

function isPaper(value: string | null): value is Paper {
  return value !== null && Object.hasOwn(PAPERS, value);
}

function cardsCss(layout: CardLayout, paper: Paper, fill: string): string {
  return `
.tabs { display: flex; gap: 8px; overflow-x: auto; margin: 0 0 var(--space-sm); }
.tabs a { flex: none; display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border-radius: var(--radius-pill); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; }
.kit-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); margin: var(--space-sm) 0 0; }
.kit-bar .note { flex: 1 1 12rem; margin: 0; color: var(--muted); font-size: 0.875rem; }
button.print { width: auto; min-height: 48px; margin: 0; padding: 0 24px; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.sheet { container-type: inline-size; display: flex; flex-direction: column; width: 100%; max-width: 24rem; aspect-ratio: ${PAGE_ASPECT[paper][layout]}; margin: var(--space-md) auto; background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35); overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body.host > .sheet { width: calc(100% - 2 * var(--pad)); margin: var(--space-md) auto; }
.sheet.tent { max-width: 40rem; }
.sheet.a4 { max-width: 30rem; }
.face { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: safe center; text-align: center; padding: 6cqw; }
.face.flip { transform: rotate(180deg); }
.face h2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; flex: none; font-size: 9cqw; line-height: 1.1; margin: 0; overflow-wrap: normal; text-wrap: balance; }
.face h2.long { font-size: 6.5cqw; }
.face p { margin: 1cqw 0; }
.face .when { font-size: 4cqw; }
.face .qr { flex: none; width: 55cqw; margin: 4cqw auto; line-height: 0; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-size: 4.5cqw; font-weight: 700; text-wrap: balance; }
.face .pw { font-size: 3.5cqw; }
.face .url { font-size: 3.5cqw; white-space: nowrap; }
.face .url.full { font: 700 3.2cqw/1.3 var(--font-counter); white-space: normal; }
.face .url.full span { display: block; font: 400 2.6cqw/1.3 system-ui, sans-serif; }
.sheet.tent .face + .face { border-top: 1px dashed #000; }
.sheet.a6 .face h2, .sheet.tent .face h2 { color: ${fill}; }
.sheet.tent .face { flex-direction: row; gap: 4cqw; padding: 3.5cqw 6cqw; text-align: left; }
.sheet.tent .face .qr { flex: none; width: 26cqw; margin: 0; }
.sheet.tent .face .text { flex: 1; min-width: 0; }
.sheet.tent .face h2 { -webkit-line-clamp: 2; font-size: 5cqw; }
.sheet.tent .face h2.long { font-size: 3.6cqw; }
.sheet.tent .face .when, .sheet.tent .face .how { font-size: 2.4cqw; }
.sheet.tent .face .pw { font-size: 1.8cqw; }
.sheet.tent .face .url.full { font-size: 2cqw; margin-top: 1.5cqw; }
.sheet.tent .face .url.full span { font-size: 1.5cqw; }
.sheet.a4 .band { flex: none; padding: 4cqw 6cqw; background: ${fill}; color: #fff; font: 800 5cqw/1 var(--font-wrapper); letter-spacing: 0.04em; text-transform: uppercase; text-align: center; }
.sheet.a4 .face { justify-content: space-evenly; padding: 4cqw 8cqw 6cqw; }
.sheet.a4 .face h2 { font-size: 10cqw; }
.sheet.a4 .face h2.long { font-size: 7cqw; }
.sheet.a4 .face .url.full { font-size: 3.8cqw; }
.sheet.a4 .face .url.full span { font-size: 3cqw; }
.sheet.a4 .face .qr { width: 48cqw; margin: 2cqw auto; }
@page { size: ${PAGE_SIZE[paper][layout]}; margin: 0; }
@media print {
  html, body.host { height: 100%; }
  body.host { padding: 0; background: #fff; }
  .noprint, .appbar { display: none !important; }
  body.host > .sheet { width: 100%; max-width: none; height: 100vh; aspect-ratio: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; break-inside: avoid; break-after: avoid; }
}
`;
}

function howLine(event: KitEvent): string {
  if (event.invite_only === 1) return "Invited? Open the link in your invite email, or scan to get it sent again";
  if (event.just_me === 1) return "Scan to see the photos, no app needed";
  return "Scan to add your photos, no app needed";
}

function CardFace({ event, link, layout, flip }: { event: KitEvent; link: string; layout: CardLayout; flip?: boolean }) {
  const bare = link.replace(/^https?:\/\//, "");
  const shortUrl = `${bare.slice(0, -event.share_token.length + SHORT_LINK_TOKEN_CHARS)}…`;
  const linkStart = bare.slice(0, -event.share_token.length);
  const isFullLink = layout !== "a6";
  const isTent = layout === "tent";
  const isLongName = Array.from(event.name).length > LONG_NAME_CHARS;
  const text = (
    <>
      <h2 class={isLongName ? "long" : undefined}>{event.name}</h2>
      <p class="when">{formatEventDate(event.event_date)}</p>
      {isTent ? null : <div class="qr">{raw(qrSvg(link))}</div>}
      <p class="how">{howLine(event)}</p>
      {event.protected === 1 ? <p class="pw">You'll also need the password. Ask your host.</p> : null}
      {isFullLink ? (
        <p class="url full">
          <span>Or type</span>
          {linkStart}
          <wbr />
          {event.share_token}
        </p>
      ) : (
        <p class="url">{shortUrl}</p>
      )}
    </>
  );
  if (!isTent) return <div class={flip ? "face flip" : "face"}>{text}</div>;
  return (
    <div class={flip ? "face flip" : "face"}>
      <div class="qr">{raw(qrSvg(link))}</div>
      <div class="text">{text}</div>
    </div>
  );
}

function CardsPage({ event, layout, paper }: { event: KitEvent; layout: CardLayout; paper: Paper }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const kitUrl = (l: CardLayout, p: Paper) => `/host/events/${event.id}/cards?layout=${l}${p === "letter" ? "&paper=letter" : ""}`;
  const fold = layout === "tent" ? " Fold along the dashed line so it stands up and reads from both sides." : "";
  return (
    <Layout title={`Print kit · ${event.name}`} css={cardsCss(layout, paper, WRAPPERS[parseWrapper(event.wrapper)].fill)} bodyClass="host">
      <AppBar title="Print kit" />
      <nav class="tabs noprint" aria-label="What to print">
        {(Object.keys(CARD_LAYOUTS) as CardLayout[]).map((key) => (
          <a href={kitUrl(key, paper)} aria-current={key === layout ? "page" : undefined}>
            {CARD_LAYOUTS[key]}
          </a>
        ))}
      </nav>
      {layout === "a6" ? null : (
        <nav class="tabs paper noprint" aria-label="Paper size">
          {(Object.keys(PAPERS) as Paper[]).map((key) => (
            <a href={kitUrl(layout, key)} aria-current={key === paper ? "page" : undefined}>
              {PAPERS[key]}
            </a>
          ))}
        </nav>
      )}
      <div class="kit-bar noprint">
        <p class="note">Use your browser's Print, or Save as PDF.{fold}</p>
        <button type="button" class="print">
          Print
        </button>
      </div>
      <section class={`sheet ${layout}`}>
        {layout === "a4" ? <div class="band">{event.just_me === 1 ? "See the photos" : "Share your photos"}</div> : null}
        {layout === "tent" ? <CardFace event={event} link={link} layout={layout} flip /> : null}
        <CardFace event={event} link={link} layout={layout} />
      </section>
      <script type="module" src={clientScriptUrl("print")} />
    </Layout>
  );
}

async function cardsPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, just_me, password_hash IS NOT NULL AS protected, invite_only FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<KitEvent>();
  if (!event) return notFound();
  const params = new URL(request.url).searchParams;
  const askedLayout = params.get("layout");
  const askedPaper = params.get("paper");
  const layout: CardLayout = isCardLayout(askedLayout) ? askedLayout : "a6";
  const paper: Paper = isPaper(askedPaper) ? askedPaper : "a4";
  return renderPage(<CardsPage event={event} layout={layout} paper={paper} />);
}


export type EventStats = {
  guests: number;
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
      (SELECT COUNT(*) FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE event_id = ?1 AND approved = 1)) AS comments
    FROM photos WHERE event_id = ?1 AND approved = 1`,
  )
    .bind(eventId)
    .first<{ guests: number; photos: number; likes: number; comments: number }>();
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
        <span id={id}>{value}</span>
      </span>
      <span class="tile-label">{label}</span>
      {hint ? <span class="tile-hint">{hint}</span> : null}
    </div>
  );
}

function StatsCard({ stats, justMe }: { stats: EventStats; justMe: boolean }) {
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
            <StatTile id="stat-failed-uploads" value={stats.failedUploads} label="Failed uploads" hint="Photos guests tried to upload that did not go through" sentence={`Failed uploads: ${stats.failedUploads}`} />
          </>
        )}
      </div>
      {stats.top.length ? (
        <ol class="top">
          {stats.top.map((t) => (
            <li>
              {t.name} · {photoCount(t.photos)}
            </li>
          ))}
        </ol>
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

const HOST_EVENT_PATH_PATTERN = /^\/host\/events\/(\d+)$/;

type HostEvent = EventRow & {
  extended: number;
  faces_enabled: number;
  protected: number;
  cover_photo_id: string | null;
  welcome_note: string | null;
  approval_required: number;
  just_me: number;
  invite_only: number;
  reveal_mode: string;
  reveal_at: number | null;
};
type PendingPhoto = { id: string; guest_name: string };

type HostEventProps = {
  event: HostEvent;
  stats: EventStats;
  pending: PendingPhoto[];
  invited: string[];
  hasPhotos: boolean;
  downloadSent: boolean;
  challenges: { id: number; name: string }[];
};

const HOST_EVENT_CSS = `
.qr { display: flex; justify-content: center; margin: 8px 0; }
.qr .tile { background: #fff; border-radius: 16px; padding: 16px; width: 100%; max-width: 232px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: auto; }
.linkrow { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.linkrow .link { flex: 1 0 100%; min-width: 0; color: var(--muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.hour-axis { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
.tile { display: flex; flex-direction: column; gap: 6px; padding: 16px; border-radius: 12px; background: var(--raised); border: 1px solid var(--line); }
.tile-number { font: 700 1.75rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
.tile-label { font-size: 0.75rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.tile-hint { font-size: 0.8125rem; line-height: 1.3; color: var(--muted); }
.chart { position: relative; }
.chart-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
.hours .bar:hover, .hours .bar:focus { fill: var(--line); outline: none; }
.linkrow button.icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); }
.linkrow button[hidden] { display: none; }
.linkrow svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-header { margin: 0 0 24px; }
.cover-hero { position: relative; aspect-ratio: 16 / 9; background: var(--raised); overflow: hidden; }
.cover-hero img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cover-hero .change-cover { position: absolute; right: 8px; bottom: 8px; width: auto; min-height: 36px; margin: 0; padding: 0 12px; border: 0; border-radius: 999px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 14px; font-weight: 600; }
.cover-hero .cover-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; width: 100%; height: 100%; margin: 0; border: 2px dashed var(--line); border-radius: 0; background: transparent; color: var(--muted); font-weight: 600; box-sizing: border-box; }
.cover-hero .cover-empty svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 16px 0 0; color: var(--muted); }
.event-row .extend-soon { flex: 1 1 100%; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); font: inherit; text-align: left; text-decoration: underline; }
.event-row .guest-count { flex: 1; white-space: nowrap; }
.event-row a.pill { width: auto; margin: 0; min-height: 48px; padding: 0 20px; }
.appbar .counter { flex: none; padding: 2px 8px; border-radius: var(--radius-counter); background: var(--counter-black); color: var(--print-white); font: 700 1.25rem/1.3 var(--font-counter); }
.appbar .dateline { flex: 1 0 100%; grid-column: 1 / -1; order: 3; margin: 0; font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85; }
.appbar:has(.counter) h1 { min-width: 0; }
.appbar:has(.counter) .counter { grid-column: 3; }
.appbar:has(.counter) { flex-wrap: wrap; background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); backdrop-filter: none; -webkit-backdrop-filter: none; }
.appbar:has(.counter) .back { color: var(--print-white); }
.sharecard .group { border-radius: 12px; background: var(--raised); border: 1px solid var(--line); overflow: hidden; margin-bottom: 16px; }
.sharecard .linkrow { flex-wrap: nowrap; min-height: 48px; margin: 0; padding-left: 16px; }
.sharecard .linkrow .link { flex: 1 1 auto; cursor: pointer; }
.linkrow .link.open { white-space: normal; overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
.sharecard .group > .note { margin: 0; padding: 0 16px 8px; }
.sharecard form { margin: 0; }
.settings-group { margin-bottom: 16px; }
.settings-group .group { border-radius: 12px; background: var(--raised); border: 1px solid var(--line); overflow: hidden; }
.settings-group .setting-row { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--fg); font-family: inherit; font-size: 1rem; font-weight: 600; line-height: 1.3; text-align: left; }
.settings-group .setting-row:first-child { border-top: 0; }
.settings-group .setting-row svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.settings-group .setting-row .title { flex: 1; min-width: 0; }
.settings-group .setting-row .value { flex: none; color: var(--muted); font-weight: 400; }
.settings-group .setting-row .chevron { width: 18px; height: 18px; color: var(--muted); }
.settings-group .setting-row.destructive .title, .settings-group .setting-row.destructive svg:not(.chevron) { color: var(--void-red); }
body.host .settings-group .setting-row, body.host .sharecard .action { border-top-color: var(--line); }
.settings-group .setting-row:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
#qr-sheet .qr .tile { max-width: 280px; }
button.view-pending { width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: none; }
button.view-pending img { display: block; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; }
#review-photo { display: block; width: 100%; max-height: 60vh; object-fit: contain; margin-bottom: var(--space-sm); }
#review-sheet form, #review-delete-sheet form { margin-top: 8px; }
.sharecard .action, #qr-sheet .action { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--link); font-family: inherit; font-size: 1rem; font-weight: 600; line-height: 1.3; text-align: left; text-decoration: none; }
#qr-sheet .action { margin-top: 8px; border-top: 0; }
.action svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.action:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { .sharecard .action:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); } }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form > button:not(.action) { width: auto; padding-left: 20px; padding-right: 20px; }
}
#toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--fg); color: var(--bg); padding: 8px 16px; border-radius: 999px; font-size: 14px; opacity: 0; pointer-events: none; transition: opacity 0.15s; }
#toast.show { opacity: 1; }
div.card h2:not(.section-label) { font-size: 17px; margin: 8px 0; }
div.card form, div.card p { margin: 0; }
.note { color: var(--muted); font-size: 0.875rem; margin: 0 0 8px; }
.cover-row { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
.cover-row > span:not(.cover-preview) { flex: 1; }
dialog.sheet .cover-row button { width: auto; min-height: 48px; margin: 0; }
.cover-preview { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); }
#cover-sheet .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; max-height: 55vh; overflow-y: auto; margin-top: var(--space-sm); }
dialog.sheet button.tile { margin: 0; padding: 0; min-height: 0; aspect-ratio: 1; border: 0; border-radius: 0; background: var(--line); overflow: hidden; }
dialog.sheet button.tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
dialog.sheet button.tile[aria-current="true"] { outline: 3px solid var(--accent); outline-offset: -3px; }
textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
textarea:focus { outline: none; border-color: var(--accent); }
.welcome-form .note { margin-top: 0; }
.welcome-form .char-count { margin-top: 4px; text-align: right; }
.welcome-form .char-count.near-limit { color: var(--void-red); }
a.pill { justify-content: center; width: 100%; margin-top: 8px; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; text-decoration: none; }
a.outline { justify-content: center; width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 999px; font-weight: 700; text-decoration: none; margin-top: 8px; }
@media print {
  body > *:not(#qr-sheet) { display: none; }
  #qr-sheet { position: static; display: block; box-shadow: none; animation: none; }
  #qr-sheet > *:not(.qr) { display: none; }
  .qr .tile { width: auto; max-width: none; padding: 0; }
  .qr svg { width: 15cm; max-width: none; height: 15cm; }
}
`;

function EventHeader({ event, stats, hasPhotos }: { event: HostEvent; stats: EventStats; hasPhotos: boolean }) {
  const unit = event.just_me === 1 ? "visitor" : "guest";
  const guests = stats.guests === 1 ? `1 ${unit}` : `${stats.guests} ${unit}s`;
  const coverId = event.cover_photo_id;
  const isClose = daysLeft(event.expires_at).soon;
  const canExtendSoon = isClose && !event.extended;
  const placeholder = (
    <>
      {raw(CAMERA_ICON)}
      Add a cover photo
    </>
  );
  return (
    <div class="event-header">
      <div class="cover-hero">
        {coverId ? <img src={`/e/${event.share_token}/photos/${coverId}/display`} alt="Cover photo" /> : null}
        {coverId ? (
          <button type="button" class="change-cover" id="cover-change-hero">
            Change cover
          </button>
        ) : hasPhotos ? (
          <button type="button" class="cover-empty" id="cover-change-hero">
            {placeholder}
          </button>
        ) : (
          <div class="cover-empty">{placeholder}</div>
        )}
      </div>
      <div class="event-row">
        {canExtendSoon ? (
          <button type="button" class="extend-soon" data-sheet="extend-sheet">
            Extend by 90 days
          </button>
        ) : null}
        <span class="guest-count">{guests}</span>
        <a class="pill" href={`/e/${event.share_token}`}>
          Open event
        </a>
      </div>
    </div>
  );
}

function ShareGroup({ event, downloadSent }: { event: HostEvent; downloadSent: boolean }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return (
    <div class="sharecard">
      <h2 class="section-label">Share with guests</h2>
      <div class="group">
        <div class="linkrow">
          <span class="link" data-link={link} data-short={shortLink(link)} role="button" tabindex={0} aria-expanded="false" title={link}>
            {shortLink(link)}
          </span>
          <button type="button" class="copy icon" data-link={link} aria-label="Copy link">
            {raw(COPY_ICON)}
          </button>
          <button type="button" class="share icon" data-link={link} data-name={event.name} aria-label="Share" hidden>
            {raw(SHARE_ICON)}
          </button>
        </div>
        <div id="pw-note">{event.protected ? <p class="note">Guests will also need the password</p> : null}</div>
        <a class="action" id="cards" href={`/host/events/${event.id}/cards`}>
          {raw(CARDS_ICON)}
          Print kit
        </a>
        <button type="button" class="secondary action" id="show-qr">
          {raw(QR_ICON)}
          Show QR code
        </button>
        <button type="button" class="secondary action" id="messages">
          {raw(MESSAGES_ICON)}
          Messages
        </button>
        <a class="action" id="slideshow" href={`/e/${event.share_token}/slideshow`}>
          {raw(SLIDESHOW_ICON)}
          Start slideshow
        </a>
        <form method="post" action={`/host/events/${event.id}/download-link`} class="download-link">
          <button type="submit" class="secondary action">
            {raw(ZIP_ICON)}
            Email me a zip link
          </button>
        </form>
        {downloadSent ? (
          <p class="note" role="status">
            Link sent to your email.
          </p>
        ) : null}
      </div>
      <div id="toast" role="status"></div>
    </div>
  );
}

function QrSheet({ event }: { event: HostEvent }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return (
    <dialog id="qr-sheet" class="sheet" aria-labelledby="qr-title">
      <SheetHeader>
        <h2 id="qr-title">QR code</h2>
      </SheetHeader>
      <div class="qr">
        <div class="tile">{raw(qrSvg(link))}</div>
      </div>
      <button type="button" class="secondary action print">
        {raw(PRINT_ICON)}
        Print QR code
      </button>
    </dialog>
  );
}

function ReviewCard({ event, pending }: { event: HostEvent; pending: PendingPhoto[] }) {
  return (
    <div class="card review">
      <h2>To review ({pending.length})</h2>
      <form method="post" action={`/host/events/${event.id}/review/all/approve`}>
        <button type="submit" class="secondary">
          Approve all
        </button>
      </form>
      {pending.map((p) => (
        <div class="pending-photo">
          <button type="button" class="view-pending" data-id={p.id} data-name={p.guest_name} aria-label={`View photo by ${p.guest_name}`}>
            <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" />
          </button>
          <span>{p.guest_name}</span>
          <form method="post" action={`/host/events/${event.id}/review/${p.id}/approve`}>
            <button type="submit" class="secondary">
              Approve
            </button>
          </form>
          <button type="button" class="danger delete-pending" data-id={p.id} data-name={p.guest_name} aria-label={`Delete photo by ${p.guest_name}`}>
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}

function ReviewSheet({ event }: { event: HostEvent }) {
  return (
    <dialog id="review-sheet" class="sheet" aria-labelledby="review-title" data-photo-base={`/e/${event.share_token}/photos/`} data-review-base={`/host/events/${event.id}/review/`}>
      <SheetHeader>
        <h2 id="review-title">Photo to review</h2>
      </SheetHeader>
      <img id="review-photo" alt="" />
      <form method="post" id="review-approve">
        <button type="submit">Approve</button>
      </form>
      <form method="post" id="review-delete">
        <button type="submit" class="danger">
          Delete
        </button>
      </form>
    </dialog>
  );
}

function ReviewDeleteSheet({ event }: { event: HostEvent }) {
  return (
    <dialog id="review-delete-sheet" class="sheet" aria-labelledby="review-delete-title" data-review-base={`/host/events/${event.id}/review/`}>
      <SheetHeader>
        <h2 id="review-delete-title">Delete this photo?</h2>
      </SheetHeader>
      <p class="note">It's removed for good. This can't be undone.</p>
      <form method="post" id="review-delete-form">
        <button type="submit" class="danger">
          Delete photo
        </button>
      </form>
      <button type="button" class="secondary cancel">
        Cancel
      </button>
    </dialog>
  );
}

function CoverPicker({ event, hasPhotos }: { event: HostEvent; hasPhotos: boolean }) {
  if (!hasPhotos) return <p class="note">Upload photos to pick a cover.</p>;
  return (
    <>
      <input type="hidden" name="cover" value={event.cover_photo_id ?? ""} />
      <div class="cover-row">
        {event.cover_photo_id ? (
          <img class="cover-preview" src={`/e/${event.share_token}/photos/${event.cover_photo_id}/thumb`} alt="" />
        ) : (
          <span class="cover-preview" aria-hidden="true"></span>
        )}
        <span>{event.cover_photo_id ? "Cover photo" : "No cover"}</span>
        <button type="button" class="secondary" id="cover-change">
          Change
        </button>
      </div>
    </>
  );
}

function WelcomeForm({ event, hasPhotos }: { event: HostEvent; hasPhotos: boolean }) {
  return (
    <form method="post" action={`/host/events/${event.id}/welcome`} class="welcome-form">
      <label>
        Welcome note{" "}
        <textarea name="note" maxlength={WELCOME_NOTE_MAX} rows={3}>
          {event.welcome_note ?? ""}
        </textarea>
      </label>
      <p class="note char-count" data-max={WELCOME_NOTE_MAX} data-near={WELCOME_NOTE_NEAR}>
        {(event.welcome_note ?? "").length} / {WELCOME_NOTE_MAX}
      </p>
      <p class="note">Guests see it at the top of the event page. Up to {WELCOME_NOTE_MAX} characters.</p>
      <CoverPicker event={event} hasPhotos={hasPhotos} />
      <button type="submit">
        Save
      </button>
    </form>
  );
}

function SwitchForm({ event, path, cls, field, label, checked, note }: { event: HostEvent; path: string; cls: string; field: string; label: string; checked: boolean; note: string }) {
  return (
    <form method="post" action={`/host/events/${event.id}/${path}`} class={cls}>
      <label class="switch-row">
        <span>{label}</span>
        <input type="checkbox" role="switch" name={field} value="1" checked={checked} />
      </label>
      <p class="note">{note}</p>
      <noscript>
        <button type="submit" class="secondary">
          Save
        </button>
      </noscript>
    </form>
  );
}

function InviteSection({ event, invited }: { event: HostEvent; invited: string[] }) {
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/invites`} class="invite-add">
        <label>
          Invite a guest <input type="email" name="email" autocapitalize="off" required autocomplete="off" />
        </label>
        <button type="submit">
          Send invitation
        </button>
      </form>
      {invited.length ? (
        <ul class="invited">
          {invited.map((email) => (
            <li>
              <span>{email}</span>
              <form method="post" action={`/host/events/${event.id}/invites/remove`}>
                <input type="hidden" name="email" value={email} />
                <button type="submit" class="danger" aria-label={`Remove ${email}`}>
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function PasswordForm({ event }: { event: HostEvent }) {
  const isProtected = event.protected === 1;
  return (
    <form method="post" action={`/host/events/${event.id}/password`} class="protect">
      <label class="switch-row">
        <span>Password protect this event</span>
        <input type="checkbox" role="switch" name="protect" value="1" checked={isProtected} />
      </label>
      <div class="pw" hidden={!isProtected}>
        <label>
          {isProtected ? "New password" : "Password"}{" "}
          <input type="password" name="password" minlength={PASSWORD_MIN} maxlength={PASSWORD_MAX} autocomplete="new-password" disabled={!isProtected} />
        </label>
        <button type="submit">
          {isProtected ? "Change password" : "Save password"}
        </button>
      </div>
      <p class="note">Guests need the link and the password. If you forget it, set a new one.</p>
    </form>
  );
}

function ExtendForm({ event }: { event: HostEvent }) {
  const extendedUntil = formatEventDate(new Date(event.expires_at + EVENT_LIFETIME_MS).toISOString().slice(0, 10));
  return (
    <>
      <p class="note">Moves the expiry to {extendedUntil}. You can only do this once.</p>
      <form method="post" action={`/host/events/${event.id}/extend`} class="extend">
        <button type="submit">
          Extend by 90 days
        </button>
      </form>
    </>
  );
}

const CHEVRON_ICON = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const CLOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>';
const FACE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><path d="M8.5 15c1 1 2.2 1.5 3.5 1.5s2.5-.5 3.5-1.5"/></svg>';
const PERSON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/></svg>';
const PALETTE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-.9-.7-1.3-.7-2.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>';
const NOTE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>';
const TARGET_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>';
const UNLINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 3.5 8.5M4 4l16 16"/></svg>';
const EXTEND_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

const onOff = (isOn: boolean) => (isOn ? "On" : "Off");

function SettingRow({ sheet, icon, title, value, id, destructive }: { sheet: string; icon: string; title: string; value: Child; id?: string; destructive?: boolean }) {
  return (
    <button type="button" class={destructive ? "secondary setting-row destructive" : "secondary setting-row"} data-sheet={sheet} id={id}>
      {raw(icon)}
      <span class="title">{title}</span>
      <span class="value">{value}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

function SettingSheet({ id, title, children }: { id: string; title: string; children: Child }) {
  return (
    <dialog id={id} class="sheet" aria-labelledby={`${id}-title`}>
      <SheetHeader>
        <h2 id={`${id}-title`}>{title}</h2>
      </SheetHeader>
      {children}
    </dialog>
  );
}

function joinValue(event: HostEvent): string {
  if (event.invite_only) return "Invite-only";
  if (event.protected) return "Password";
  return "Link";
}

function revealValue(event: HostEvent): Child {
  const reveal = parseReveal(event);
  if (reveal.mode === "now") return "Right away";
  if (reveal.mode === "never") return "Only me";
  return <RevealTime at={reveal.at} />;
}

function GuestPageGroup({ event, challenges }: { event: HostEvent; challenges: HostEventProps["challenges"] }) {
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  return (
    <div class="settings-group">
      <h2 class="section-label">Guest page</h2>
      <div class="group" id="guest-card">
        <SettingRow sheet="wrapper-sheet" id="wrapper-change" icon={PALETTE_ICON} title="Colour" value={<span id="wrapper-name">{WRAPPERS[parseWrapper(event.wrapper)].label}</span>} />
        <SettingRow sheet="welcome-sheet" icon={NOTE_ICON} title="Welcome note" value={hasNote ? "Added" : "None"} />
        {event.just_me === 1 ? null : <SettingRow sheet="challenges-sheet" icon={TARGET_ICON} title="Photo challenges" value={challenges.length ? String(challenges.length) : "None"} />}
      </div>
    </div>
  );
}

function DangerGroup({ event }: { event: HostEvent }) {
  return (
    <div class="settings-group">
      <h2 class="section-label">Danger</h2>
      <div class="group" id="danger-card">
        {event.extended ? null : <SettingRow sheet="extend-sheet" icon={EXTEND_ICON} title="Extend by 90 days" value="Once" />}
        <SettingRow sheet="revoke-sheet" icon={UNLINK_ICON} title="Revoke link" value="" destructive />
      </div>
    </div>
  );
}

function SettingsGroup({ event }: { event: HostEvent }) {
  const isEveryoneAdding = event.just_me !== 1;
  return (
    <div class="settings-group">
      <h2 class="section-label">Settings</h2>
      <div class="group" id="settings-card">
        <SettingRow sheet="join-sheet" icon={LOCK_ICON} title="Who can join" value={joinValue(event)} />
        <SettingRow sheet="reveal-sheet" icon={CLOCK_ICON} title="When guests see photos" value={revealValue(event)} />
        {isEveryoneAdding ? <SettingRow sheet="approval-sheet" icon={CHECK_ICON} title="Approve photos first" value={onOff(event.approval_required === 1)} /> : null}
        {isEveryoneAdding ? <SettingRow sheet="faces-sheet" icon={FACE_ICON} title="Let guests find photos they're in" value={onOff(event.faces_enabled === 1)} /> : null}
        <SettingRow sheet="just-me-sheet" icon={PERSON_ICON} title="Just me" value={onOff(event.just_me === 1)} />
      </div>
    </div>
  );
}

function SettingsSheets({ event, invited, hasPhotos, challenges }: { event: HostEvent; invited: string[]; hasPhotos: boolean; challenges: HostEventProps["challenges"] }) {
  const isEveryoneAdding = event.just_me !== 1;
  return (
    <div id="settings-sheets">
      <SettingSheet id="welcome-sheet" title="Welcome note">
        <WelcomeForm event={event} hasPhotos={hasPhotos} />
      </SettingSheet>
      {isEveryoneAdding ? (
        <SettingSheet id="challenges-sheet" title="Photo challenges">
          <ChallengeSection eventId={event.id} challenges={challenges} />
        </SettingSheet>
      ) : null}
      <SettingSheet id="join-sheet" title="Who can join">
        <SwitchForm
          event={event}
          path="invite-only"
          cls="invite-only"
          field="invite_only"
          label="Invite-only"
          checked={event.invite_only === 1}
          note="Only guests you invite by email get in, each through their own link. The shared link and QR code stop working."
        />
        {event.invite_only ? <InviteSection event={event} invited={invited} /> : null}
        <PasswordForm event={event} />
      </SettingSheet>
      <SettingSheet id="reveal-sheet" title="When guests see photos">
        <RevealForm eventId={event.id} columns={event} />
      </SettingSheet>
      {isEveryoneAdding ? (
        <SettingSheet id="approval-sheet" title="Approve photos first">
          <SwitchForm
            event={event}
            path="approval"
            cls="approval"
            field="approval"
            label="Approve photos before guests see them"
            checked={event.approval_required === 1}
            note="New photos stay hidden from other guests until you approve them. Whoever uploaded a photo can still see it."
          />
        </SettingSheet>
      ) : null}
      {isEveryoneAdding ? (
        <SettingSheet id="faces-sheet" title="Let guests find photos they're in">
          <SwitchForm
            event={event}
            path="faces"
            cls="faces"
            field="faces"
            label="Let guests find photos they're in"
            checked={event.faces_enabled === 1}
            note="Guests can choose to find photos of themselves. Nobody is matched unless they turn it on."
          />
        </SettingSheet>
      ) : null}
      <SettingSheet id="just-me-sheet" title="Just me">
        <SwitchForm
          event={event}
          path="just-me"
          cls="just-me"
          field="just_me"
          label="Just me"
          checked={event.just_me === 1}
          note="Only you can add photos. Everyone with the link can still view, download, like and comment."
        />
      </SettingSheet>
      {event.extended ? null : (
        <SettingSheet id="extend-sheet" title="Extend this event">
          <ExtendForm event={event} />
        </SettingSheet>
      )}
      <dialog id="revoke-sheet" class="sheet" aria-labelledby="revoke-title">
        <SheetHeader>
          <h2 id="revoke-title">Revoke this link?</h2>
        </SheetHeader>
        <p class="hint">The old link and QR code will stop working for everyone who has them. Photos stay.</p>
        <form method="post" action={`/host/events/${event.id}/revoke`} class="revoke">
          <button type="submit" id="revoke-confirm" class="danger">
            Yes, revoke it
          </button>
        </form>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </dialog>
    </div>
  );
}

function HostEventPage({ event, stats, pending, invited, hasPhotos, downloadSent, challenges }: HostEventProps) {
  return (
    <Layout title={event.name} head={raw(installHead(HOST_MANIFEST_PATH))} css={HOST_EVENT_CSS + WRAPPER_CSS + MESSAGES_CSS + CHALLENGE_SECTION_CSS + REVEAL_CSS} bodyClass="host">
      <AppBar title={event.name} count={stats.photos} dateline={`${formatEventDate(event.event_date)} · ${daysLeft(event.expires_at).text}`} />
      <section class="event">
        <EventHeader event={event} stats={stats} hasPhotos={hasPhotos} />
        <ShareGroup event={event} downloadSent={downloadSent} />
        {pending.length ? <ReviewCard event={event} pending={pending} /> : null}
        <GuestPageGroup event={event} challenges={challenges} />
        <SettingsGroup event={event} />
        <StatsCard stats={stats} justMe={event.just_me === 1} />
        <DangerGroup event={event} />
        <SettingsSheets event={event} invited={invited} hasPhotos={hasPhotos} challenges={challenges} />
      </section>
      <dialog id="cover-sheet" class="sheet" aria-labelledby="cover-title" data-event-id={event.id} data-share-token={event.share_token}>
        <SheetHeader>
          <h2 id="cover-title">Cover photo</h2>
        </SheetHeader>
        <button type="button" class="secondary" id="cover-none">
          No cover
        </button>
        <div class="cover-grid" id="cover-grid"></div>
      </dialog>
      <QrSheet event={event} />
      {pending.length ? <ReviewSheet event={event} /> : null}
      {pending.length ? <ReviewDeleteSheet event={event} /> : null}
      <WrapperSheet eventId={event.id} wrapper={parseWrapper(event.wrapper)} />
      <MessagesSheet event={messageEvent(event)} />
      <script type="module" src={clientScriptUrl("host")} />
    </Layout>
  );
}

function messageEvent(event: HostEvent): MessageEvent {
  return {
    name: event.name,
    eventDate: event.event_date,
    link: `${SHARE_ORIGIN}/e/${event.share_token}`,
    justMe: event.just_me === 1,
    passwordNeeded: event.protected === 1,
    inviteOnly: event.invite_only === 1,
  };
}

async function hostEventPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, extended, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, approval_required, invite_only, just_me, reveal_mode, reveal_at FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<HostEvent>();
  if (!event) return notFound();
  const hasPhotos = (await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE event_id = ? AND approved = 1 LIMIT 1").bind(event.id).first()) !== null;
  const pending = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
  const invited = event.invite_only
    ? (await env.DB.prepare("SELECT email FROM invites WHERE event_id = ? ORDER BY created_at, email").bind(event.id).all<{ email: string }>()).results.map((i) => i.email)
    : [];
  const stats = await eventStats(env, event.id);
  const downloadSent = new URL(request.url).searchParams.get("download") === "sent";
  const challenges = await hostChallenges(env, event.id);
  return renderPage(<HostEventPage event={event} stats={stats} pending={pending} invited={invited} hasPhotos={hasPhotos} downloadSent={downloadSent} challenges={challenges} />);
}


const FACES_PATH_PATTERN = /^\/host\/events\/(\d+)\/faces$/;

async function setFaces(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const enabled = form.get("faces") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ? AND host_email = ?")
    .bind(enabled, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setJustMe(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const justMe = form.get("just_me") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET just_me = ? WHERE id = ? AND host_email = ?").bind(justMe, id, email).run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setApproval(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const required = form.get("approval") === "1" ? 1 : 0;
  const updated = await env.DB.prepare("UPDATE events SET approval_required = ? WHERE id = ? AND host_email = ?")
    .bind(required, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function reviewPhoto(request: Request, env: Env, id: string, target: string, action: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`).bind(id, email).first<EventRow>();
  if (!event) return notFound();
  const back = new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
  if (action === "approve") {
    const approved = await env.DB.prepare("UPDATE photos SET approved = 1 WHERE event_id = ? AND approved = 0 AND (? = 'all' OR id = ?)")
      .bind(event.id, target, target)
      .run();
    return approved.meta.changes === 0 && target !== "all" ? notFound() : back;
  }
  if (target === "all") return notFound();
  const pending = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND approved = 0").bind(target, event.id).first();
  if (!pending) return notFound();
  const removed = await removePhoto(env, event, target);
  return removed.status === 204 ? back : removed;
}

async function coverPhotos(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`).bind(id, email).first<EventRow>();
  if (!event) return notFound();
  const offset = Math.max(0, Number.parseInt(new URL(request.url).searchParams.get("offset") ?? "0", 10) || 0);
  const rows = (
    await env.DB.prepare("SELECT id FROM photos WHERE event_id = ? AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?")
      .bind(event.id, COVER_PAGE_SIZE + 1, offset)
      .all<{ id: string }>()
  ).results;
  return Response.json({ ids: rows.slice(0, COVER_PAGE_SIZE).map((r) => r.id), more: rows.length > COVER_PAGE_SIZE });
}

async function setWelcome(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const note = String(form.get("note") ?? "").trim();
  if ([...note].length > WELCOME_NOTE_MAX) return badRequest(`The welcome note must be ${WELCOME_NOTE_MAX} characters or fewer.`);
  const cover = String(form.get("cover") ?? "");
  const updated = await env.DB.prepare(
    `UPDATE events SET welcome_note = ?, cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id)
    WHERE id = ? AND host_email = ?`,
  )
    .bind(note || null, cover, id, email)
    .run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setPassword(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const done = new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
  if (form.get("protect") !== "1") {
    const cleared = await env.DB.prepare(
      "UPDATE events SET password_hash = NULL, password_salt = NULL, password_version = password_version + 1 WHERE id = ? AND host_email = ?",
    )
      .bind(id, email)
      .run();
    return cleared.meta.changes === 0 ? notFound() : done;
  }
  const password = String(form.get("password") ?? "");
  if (password.length === 0) return done;
  if (password.length < PASSWORD_MIN) return badRequest(`The password must be at least ${PASSWORD_MIN} characters.`);
  if (password.length > PASSWORD_MAX) return badRequest(`The password must be ${PASSWORD_MAX} characters or fewer.`);
  const salt = randomToken();
  const updated = await env.DB.prepare(
    "UPDATE events SET password_hash = ?, password_salt = ?, password_version = password_version + 1 WHERE id = ? AND host_email = ?",
  )
    .bind(await hashPassword(password, salt), salt, id, email)
    .run();
  return updated.meta.changes === 0 ? notFound() : done;
}

async function emailDownloadLink(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<EventRow>();
  if (!event) return notFound();
  const link = await downloadLink(env, event.id);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: event.host_email,
      subject: `Download all photos from ${event.name}`,
      text: `Download every photo from "${event.name}" as a zip:\n\n${link}\n\nThe link works until the event expires and its photos are deleted. Anyone with the link can download the photos, so keep it to yourself.`,
    }),
  });
  if (!sent.ok) return badRequest("We couldn't send the email. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}?download=sent` } });
}

const REVOKE_PATH_PATTERN =/^\/host\/events\/(\d+)\/revoke$/;

async function revokeLink(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const [updated] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ? AND host_email = ?").bind(newShareToken(), id, email),
    env.DB.prepare("DELETE FROM digest_subscribers WHERE event_id IN (SELECT id FROM events WHERE id = ? AND host_email = ?)").bind(id, email),
  ]);
  if (updated!.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

const EVENT_NAME_MAX = 200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const values = { name, date };
  if (!name) return newEventPage("Please enter an event name.", values, 400);
  if (name.length > EVENT_NAME_MAX) {
    return newEventPage(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`, values, 400);
  }
  if (!date) return newEventPage("Please choose the event date.", values, 400);
  if (!isRealDate(date)) return newEventPage("Please enter a valid event date.", values, 400);

  const justMe = form.get("mode") === "just-me" ? 1 : 0;
  const now = Date.now();
  const created = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(email, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS, justMe)
    .first<{ id: number }>();
  return new Response(null, { status: 303, headers: { location: `/host/events/${created!.id}` } });
}

function NewEventPage({ error, values }: { error: string; values: { name: string; date: string } }) {
  return (
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH))} bodyClass="host">
      <AppBar title="New event" />
      <form method="post" action="/host" class="card">
        {error ? <p role="alert">{error}</p> : null}
        <label>
          Event name <input type="text" name="name" autofocus enterkeyhint="next" autocapitalize="words" value={values.name} maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" value={values.date} data-default-today={error ? undefined : ""} required />
        </label>
        <ModeChoice />
        <button type="submit">Create event</button>
      </form>
      <script type="module" src={clientScriptUrl("new-event")} />
    </Layout>
  );
}

function newEventPage(error = "", values = { name: "", date: new Date().toISOString().slice(0, 10) }, status = 200): Promise<Response> {
  return renderPage(<NewEventPage error={error} values={values} />, status);
}

const HOST_HOME_CSS = `
a.fab { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); z-index: 2; }
a.fab svg { width: 28px; height: 28px; }
a.new-event { display: none; }
.empty-state { margin: var(--space-xl) 0; text-align: center; }
.empty-state h2 { margin: 0 0 var(--space-md); }
.empty-state ol { display: inline-block; margin: 0 0 var(--space-lg); padding-left: var(--space-lg); text-align: left; color: var(--muted); }
.empty-state a.start { display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); border-radius: var(--radius-control); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
.who { margin: 0 0 var(--space-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
.new-sheet-hint { margin: 0 0 var(--space-sm); color: var(--muted); }
.event-group { margin: 0 0 var(--space-lg); }
body.host a.row .cover.letter { color: var(--print-white); }
body.host a.row .text small:not(.stamp) { font-size: 1rem; line-height: 1.5; }
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-md); }
  body.host a.row { flex-direction: column; align-items: stretch; gap: 0; padding: 0; overflow: hidden; }
  body.host a.row .cover { width: 100%; height: auto; aspect-ratio: 16 / 9; font-size: 3rem; }
  body.host a.row .text { padding: var(--space-md); }
  body.host a.row .chev { display: none; }
  a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); margin-bottom: var(--space-md); border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
}
`;

function ModeChoice() {
  return (
    <fieldset class="mode">
      <legend>Who can add photos?</legend>
      <label>
        <input type="radio" name="mode" value="everyone" checked /> Everyone can add photos
        <span class="note">Guests open the link and upload their own.</span>
      </label>
      <label>
        <input type="radio" name="mode" value="just-me" /> Just me
        <span class="note">Only you add photos. Everyone with the link can view, like and comment.</span>
      </label>
    </fieldset>
  );
}

function NewEventSheet() {
  return (
    <dialog id="new-sheet" class="sheet" aria-labelledby="new-title">
      <form method="post" action="/host">
        <SheetHeader>
          <h2 id="new-title">New event</h2>
        </SheetHeader>
        <p class="new-sheet-hint">You'll get a link and a QR code to share.</p>
        <label>
          Event name <input type="text" name="name" autocapitalize="words" enterkeyhint="next" maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" value={new Date().toISOString().slice(0, 10)} data-default-today required />
        </label>
        <ModeChoice />
        <button type="submit">Create event</button>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </form>
    </dialog>
  );
}

function EventGroup({ title, events }: { title: string; events: EventCard[] }) {
  if (events.length === 0) return null;
  return (
    <section class="event-group" aria-label={title}>
      <h2 class="section-label">{title}</h2>
      <div class="events">
        {events.map((event) => (
          <EventRow event={event} />
        ))}
      </div>
    </section>
  );
}

// Upcoming: today and later, soonest first. Past: earlier days, newest first.
export function groupEvents(events: EventCard[], today: string): { upcoming: EventCard[]; past: EventCard[] } {
  const byDate = [...events].sort((a, b) => a.event_date.localeCompare(b.event_date) || a.created_at - b.created_at || a.id - b.id);
  return {
    upcoming: byDate.filter((event) => event.event_date >= today),
    past: byDate.filter((event) => event.event_date < today).reverse(),
  };
}

function HostHomePage({ email, events }: { email: string; events: EventCard[] }) {
  const { upcoming, past } = groupEvents(events, new Date().toISOString().slice(0, 10));
  const account = (
    <form method="post" action="/logout" class="account">
      <button type="submit" class="secondary">
        Sign out
      </button>
    </form>
  );
  return (
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH))} css={HOST_HOME_CSS} bodyClass="host">
      <AppBar title="Your events" right={account} />
      <p class="who" title={`Signed in as ${email}`}>
        {email}
      </p>
      <a class="new-event" href="/host/new">
        New event
      </a>
      {events.length ? (
        <>
          <EventGroup title="Upcoming" events={upcoming} />
          <EventGroup title="Past" events={past} />
        </>
      ) : (
        <section class="empty-state" aria-labelledby="empty-title">
          <h2 id="empty-title">No events yet</h2>
          <ol>
            <li>Create an event.</li>
            <li>Print the QR code.</li>
            <li>Watch photos arrive.</li>
          </ol>
          <a class="start" href="/host/new">
            Create an event
          </a>
        </section>
      )}
      <a class="fab" href="/host/new" aria-label="New event">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      </a>
      <NewEventSheet />
      <script type="module" src={clientScriptUrl("host-home")} />
    </Layout>
  );
}

async function hostPage(email: string, env: Env): Promise<Response> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, created_at,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 1) AS photo_count,
      COALESCE(
        (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1),
        (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1)
      ) AS cover_id
    FROM events WHERE host_email = ? ORDER BY created_at DESC, id DESC`,
  )
    .bind(email)
    .all<EventCard>();
  return renderPage(<HostHomePage email={email} events={events.results} />);
}

export async function hostHome(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  return hostPage(email, env);
}

export async function newEventForm(request: Request, env: Env): Promise<Response> {
  if (!(await sessionEmail(request, env))) return Response.redirect(new URL("/login", request.url).href, 302);
  return newEventPage();
}

export async function hostRoute(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const isGet = request.method === "GET";
  const isPost = request.method === "POST";

  const eventMatch = HOST_EVENT_PATH_PATTERN.exec(path);
  if (eventMatch && isGet) return hostEventPage(request, env, eventMatch[1]!);
  const cardsMatch = CARDS_PATH_PATTERN.exec(path);
  if (cardsMatch && isGet) return cardsPage(request, env, cardsMatch[1]!);
  const revokeMatch = REVOKE_PATH_PATTERN.exec(path);
  if (revokeMatch && isPost) return revokeLink(request, env, revokeMatch[1]!);
  const facesMatch = FACES_PATH_PATTERN.exec(path);
  if (facesMatch && isPost) return setFaces(request, env, facesMatch[1]!);
  const wrapperMatch = WRAPPER_PATH_PATTERN.exec(path);
  if (wrapperMatch && isPost) return setWrapper(request, env, wrapperMatch[1]!);
  const justMeMatch = JUST_ME_PATH_PATTERN.exec(path);
  if (justMeMatch && isPost) return setJustMe(request, env, justMeMatch[1]!);
  const approvalMatch = APPROVAL_PATH_PATTERN.exec(path);
  if (approvalMatch && isPost) return setApproval(request, env, approvalMatch[1]!);
  const reviewMatch = REVIEW_PATH_PATTERN.exec(path);
  if (reviewMatch && isPost) return reviewPhoto(request, env, reviewMatch[1]!, reviewMatch[2]!, reviewMatch[3]!);
  const coverPhotosMatch = COVER_PHOTOS_PATH_PATTERN.exec(path);
  if (coverPhotosMatch && isGet) return coverPhotos(request, env, coverPhotosMatch[1]!);
  const welcomeMatch = WELCOME_PATH_PATTERN.exec(path);
  if (welcomeMatch && isPost) return setWelcome(request, env, welcomeMatch[1]!);
  const downloadLinkMatch = DOWNLOAD_LINK_PATH_PATTERN.exec(path);
  if (downloadLinkMatch && isPost) return emailDownloadLink(request, env, downloadLinkMatch[1]!);
  const passwordMatch = HOST_PASSWORD_PATH_PATTERN.exec(path);
  if (passwordMatch && isPost) return setPassword(request, env, passwordMatch[1]!);
  const inviteOnlyMatch = INVITE_ONLY_PATH_PATTERN.exec(path);
  if (inviteOnlyMatch && isPost) return setInviteOnly(request, env, inviteOnlyMatch[1]!);
  const invitesMatch = INVITES_PATH_PATTERN.exec(path);
  if (invitesMatch && isPost) return addInvite(request, env, invitesMatch[1]!);
  const challengeResponse = isPost ? await challengeRoute(request, env, path) : null;
  if (challengeResponse) return challengeResponse;
  const inviteRemoveMatch = INVITE_REMOVE_PATH_PATTERN.exec(path);
  if (inviteRemoveMatch && isPost) return removeInvite(request, env, inviteRemoveMatch[1]!);
  return null;
}
