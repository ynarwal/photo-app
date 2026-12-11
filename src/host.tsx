import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import { FROM_ADDRESS, sessionEmail, randomToken } from "./auth";
import { HOST_MANIFEST_PATH, SHARE_ORIGIN, badRequest, formatEventDate, installHead, notFound, photoCount, qrSvg } from "./html";
import { Layout, renderPage } from "./layout";
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, newShareToken } from "./access";
import { EVENT_COLUMNS, EVENT_LIFETIME_MS, daysLeft, downloadLink, formatExpiry, type EventRow } from "./expiry";
import { INVITES_PATH_PATTERN, INVITE_ONLY_PATH_PATTERN, INVITE_REMOVE_PATH_PATTERN, addInvite, removeInvite, setInviteOnly } from "./invites";

export async function removePhoto(env: Env, event: EventRow, id: string): Promise<Response> {
  const [, , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(event.id, id),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(id, event.id),
  ]);
  if (deleted!.meta.changes === 0) return notFound();
  await env.PHOTOS.delete([`events/${event.id}/${id}/original`, `events/${event.id}/${id}/thumb`, `events/${event.id}/${id}/display`]);
  return new Response(null, { status: 204 });
}

const BACK_ICON =`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`;

const HOST_SHEETS_SCRIPT = `
const SWIPE_CLOSE = 60;
let opener = null;
function openSheet(sheet) { opener = document.activeElement; sheet.showModal(); }
for (const sheet of document.querySelectorAll("dialog.sheet")) {
  let startY = null;
  if (!sheet.querySelector(".sheet-header")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "sheet-x";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.addEventListener("click", () => sheet.close());
    sheet.prepend(x);
  }
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener("pointerdown", (e) => { startY = e.clientY; });
  sheet.addEventListener("pointerup", (e) => {
    if (startY !== null && e.clientY - startY > SWIPE_CLOSE) sheet.close();
    startY = null;
  });
  sheet.addEventListener("pointercancel", () => { startY = null; });
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll("input, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
  });
  sheet.addEventListener("close", () => opener?.focus());
}
for (const cancel of document.querySelectorAll("dialog.sheet .cancel")) cancel.addEventListener("click", () => cancel.closest("dialog").close());
`;

function AppBar({ title, right }: { title: string; right?: Child }) {
  return (
    <header class="appbar">
      {right ? null : (
        <a class="back" href="/host" aria-label="Your events">
          {raw(BACK_ICON)}
        </a>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

function InlineScript({ code }: { code: string }) {
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}
const WELCOME_PATH_PATTERN = /^\/host\/events\/(\d+)\/welcome$/;
const WELCOME_NOTE_MAX = 280;
const COVER_PHOTOS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cover-photos$/;
const COVER_PAGE_SIZE = 30;
const JUST_ME_PATH_PATTERN = /^\/host\/events\/(\d+)\/just-me$/;
const APPROVAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/approval$/;
const REVIEW_PATH_PATTERN = /^\/host\/events\/(\d+)\/review\/(all|[0-9a-f-]{36})\/(approve|delete)$/;
const DOWNLOAD_LINK_PATH_PATTERN = /^\/host\/events\/(\d+)\/download-link$/;
const HOST_PASSWORD_PATH_PATTERN = /^\/host\/events\/(\d+)\/password$/;
type EventCard = EventRow & { photo_count: number; cover_id: string | null };

function EventRow({ event }: { event: EventCard }) {
  const photos = `${event.photo_count} ${event.photo_count === 1 ? "photo" : "photos"}`;
  const isExpired = event.expires_at <= Date.now();
  return (
    <a class="row" href={`/host/events/${event.id}`}>
      {event.cover_id ? (
        <img class="cover" src={`/e/${event.share_token}/photos/${event.cover_id}/thumb`} alt="" loading="lazy" />
      ) : (
        <span class="cover" aria-hidden="true">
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
const CARD_LAYOUTS = { a6: "A6 card", tent: "Tent card", a4: "A4 sign" } as const;
type CardLayout = keyof typeof CARD_LAYOUTS;
const CARD_PAGE_SIZE: Record<CardLayout, string> = { a6: "A6", tent: "A4 landscape", a4: "A4" };
const CARD_ASPECT: Record<CardLayout, string> = { a6: "105 / 148", tent: "297 / 210", a4: "210 / 297" };
const SHORT_LINK_TOKEN_CHARS = 6;

function isCardLayout(value: string | null): value is CardLayout {
  return value !== null && Object.hasOwn(CARD_LAYOUTS, value);
}

function cardsCss(layout: CardLayout): string {
  return `
.tabs { display: flex; gap: 8px; overflow-x: auto; margin: 0 0 var(--space-md); }
.tabs a { flex: none; min-height: 40px; padding: 0 16px; border-radius: var(--radius-pill); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; }
body.host .tabs a[aria-current] { background: var(--wrapper-cobalt); color: var(--print-white); }
button.print { width: auto; min-height: 48px; padding: 0 24px; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.sheet { container-type: inline-size; display: flex; flex-direction: column; width: 100%; max-width: 24rem; aspect-ratio: ${CARD_ASPECT[layout]}; margin: var(--space-md) auto; background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35); overflow: hidden; }
body.host > .sheet { width: calc(100% - 2 * var(--pad)); margin: var(--space-md) auto; }
.sheet.tent { max-width: 40rem; }
.sheet.a4 { max-width: 30rem; }
.face { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 6cqw; }
.face.flip { transform: rotate(180deg); }
.sheet.tent .face + .face { border-top: 1px dashed #000; }
.face h2 { font-size: 9cqw; line-height: 1.1; margin: 0; }
.face p { margin: 1cqw 0; }
.face .when { font-size: 4cqw; }
.face .qr { width: 55cqw; margin: 4cqw auto; line-height: 0; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-size: 4.5cqw; font-weight: 700; }
.face .url { font-size: 3.5cqw; white-space: nowrap; }
.sheet.tent .face h2 { font-size: 5cqw; }
.sheet.tent .face .when, .sheet.tent .face .how { font-size: 2.4cqw; }
.sheet.tent .face .url { font-size: 2cqw; }
.sheet.tent .face .qr { width: 24cqw; margin: 1.5cqw auto; }
.sheet.tent .face { padding: 2cqw; }
@page { size: ${CARD_PAGE_SIZE[layout]}; margin: 0; }
@media print {
  body.host { padding: 0; background: #fff; }
  .noprint, .appbar { display: none !important; }
  body.host > .sheet { width: 100%; max-width: none; height: 100vh; aspect-ratio: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; }
}
`;
}

function CardFace({ event, link, justMe, flip }: { event: EventRow; link: string; justMe: boolean; flip?: boolean }) {
  const shortUrl = `${link.replace(/^https?:\/\//, "").slice(0, -event.share_token.length + SHORT_LINK_TOKEN_CHARS)}…`;
  return (
    <div class={flip ? "face flip" : "face"}>
      <h2>{event.name}</h2>
      <p class="when">{formatEventDate(event.event_date)}</p>
      <div class="qr">{raw(qrSvg(link))}</div>
      <p class="how">{justMe ? "Scan to see the photos, no app needed" : "Scan to add your photos, no app needed"}</p>
      <p class="url">{shortUrl}</p>
    </div>
  );
}

function CardsPage({ event, layout, justMe }: { event: EventRow; layout: CardLayout; justMe: boolean }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return (
    <Layout title={`Print cards · ${event.name}`} css={cardsCss(layout)} bodyClass="host">
      <AppBar title="Print cards" />
      <nav class="tabs noprint" aria-label="Layout">
        {(Object.keys(CARD_LAYOUTS) as CardLayout[]).map((key) => (
          <a href={`/host/events/${event.id}/cards?layout=${key}`} aria-current={key === layout ? "page" : undefined}>
            {CARD_LAYOUTS[key]}
          </a>
        ))}
      </nav>
      <p class="note noprint">Use your browser's Print, or Save as PDF.</p>
      <button type="button" class="print noprint">
        Print
      </button>
      <section class={`sheet ${layout}`}>
        {layout === "tent" ? <CardFace event={event} link={link} justMe={justMe} flip /> : null}
        <CardFace event={event} link={link} justMe={justMe} />
      </section>
      <InlineScript code={`document.querySelector(".print").addEventListener("click", () => print());`} />
    </Layout>
  );
}

async function cardsPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, just_me FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<EventRow & { just_me: number }>();
  if (!event) return notFound();
  const asked = new URL(request.url).searchParams.get("layout");
  const layout: CardLayout = isCardLayout(asked) ? asked : "a6";
  return renderPage(<CardsPage event={event} layout={layout} justMe={event.just_me === 1} />);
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

function StatsCard({ stats, justMe }: { stats: EventStats; justMe: boolean }) {
  const max = Math.max(1, ...stats.hours);
  return (
    <div class="card stats" id="stats">
      <h2>Stats</h2>
      <p>
        <span id="stat-guests">{stats.guests}</span> {justMe ? "visitors" : "guests"} · <span id="stat-photos">{stats.photos}</span> photos · <span id="stat-likes">{stats.likes}</span> likes ·{" "}
        <span id="stat-comments">{stats.comments}</span> comments
      </p>
      {stats.top.length ? (
        <ol class="top">
          {stats.top.map((t) => (
            <li>
              {t.name} · {photoCount(t.photos)}
            </li>
          ))}
        </ol>
      ) : null}
      {justMe ? null : (
        <>
          <p id="stat-first-upload">Typical time to first upload: {stats.medianFirstUploadMs === null ? "No uploads yet" : formatDelay(stats.medianFirstUploadMs)}</p>
          <p id="stat-failed-uploads">Failed uploads: {stats.failedUploads}</p>
        </>
      )}
      <p class="note">Uploads by hour of day (UTC)</p>
      <svg class="hours" viewBox="0 0 240 40" width="100%" height="64" preserveAspectRatio="none" aria-label="Uploads by hour of day" style="color:var(--accent)">
        {stats.hours.map((n, hour) => {
          const h = Math.round((n / max) * 40);
          const label = `${String(hour).padStart(2, "0")}:00 UTC: ${photoCount(n)}`;
          return (
            <>
              <rect x={hour * 10 + 1} y={40 - h} width="8" height={h} fill="currentColor" />
              <rect class="bar" tabindex="0" x={hour * 10} y="0" width="10" height="40" fill="transparent" data-label={label}>
                <title>{label}</title>
              </rect>
            </>
          );
        })}
      </svg>
      <div class="hour-axis" aria-hidden="true">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
      <p class="note" id="hour-readout" aria-live="polite">
        Hover or focus a bar to see its count.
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
};
type PendingPhoto = { id: string; guest_name: string };

type HostEventProps = {
  event: HostEvent;
  stats: EventStats;
  pending: PendingPhoto[];
  invited: string[];
  hasPhotos: boolean;
  downloadSent: boolean;
};

const HOST_EVENT_CSS = `
.qr { display: flex; justify-content: center; margin: 8px 0; }
.qr .tile { background: #fff; border-radius: 16px; padding: 16px; width: 100%; max-width: 232px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: auto; }
.linkrow { display: flex; align-items: center; gap: 4px; }
.linkrow .link { flex: 1; min-width: 0; color: var(--muted); overflow: hidden; white-space: nowrap; }
.hour-axis { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }
.hours .bar:hover, .hours .bar:focus { fill: var(--line); outline: none; }
.linkrow button.icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); }
.linkrow button[hidden] { display: none; }
.linkrow svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
button.print { width: 100%; margin: 8px 0 0; }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form > button, section.event button.print { width: auto; padding-left: 20px; padding-right: 20px; }
}
#toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--fg); color: var(--bg); padding: 8px 16px; border-radius: 999px; font-size: 14px; opacity: 0; pointer-events: none; transition: opacity 0.15s; }
#toast.show { opacity: 1; }
div.card h2 { font-size: 17px; margin: 8px 0; }
div.card form, div.card p { margin: 0; }
.note { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
.cover-row { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
.cover-row > span:not(.cover-preview) { flex: 1; }
.cover-row button { width: auto; margin: 0; }
.cover-preview { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); }
#cover-sheet .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; max-height: 55vh; overflow-y: auto; margin-top: var(--space-sm); }
dialog.sheet button.tile { margin: 0; padding: 0; min-height: 0; aspect-ratio: 1; border: 0; border-radius: 0; background: var(--line); overflow: hidden; }
dialog.sheet button.tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
dialog.sheet button.tile[aria-current="true"] { outline: 3px solid var(--accent); outline-offset: -3px; }
textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
textarea:focus { outline: none; border-color: var(--accent); }
.welcome-form .note { margin-top: 0; }
a.pill { justify-content: center; width: 100%; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; text-decoration: none; }
a.outline { justify-content: center; width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 999px; font-weight: 700; text-decoration: none; margin-top: 8px; }
@media print {
  body > *:not(.event) { display: none; }
  .event > *:not(.sharecard), .sharecard > *:not(.qr) { display: none; }
  .sharecard { border: 0; padding: 0; margin: 0; }
  .qr svg { width: 15cm; max-width: none; height: 15cm; }
}
`;

function ShareCard({ event, downloadSent }: { event: HostEvent; downloadSent: boolean }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const printButtons = (
    <>
      <button type="button" class="secondary print">
        Print QR code
      </button>
      <a class="outline" id="cards" href={`/host/events/${event.id}/cards`}>
        Print cards
      </a>
    </>
  );
  return (
    <div class="card sharecard">
      <h2>Share with guests</h2>
      <div class="qr">
        <div class="tile">{raw(qrSvg(link))}</div>
      </div>
      <div class="linkrow">
        <span class="link" data-link={link} title={link}>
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
      {event.just_me === 1 ? (
        <details class="more">
          <summary>More</summary>
          {printButtons}
        </details>
      ) : (
        printButtons
      )}
      <a class="pill" href={`/e/${event.share_token}`}>
        Open event
      </a>
      <form method="post" action={`/host/events/${event.id}/download-link`} class="download-link">
        <button type="submit" class="secondary">
          Email me a zip link
        </button>
      </form>
      {downloadSent ? (
        <p class="note" role="status">
          Link sent to your email.
        </p>
      ) : null}
      <a class="outline" id="slideshow" href={`/e/${event.share_token}/slideshow`}>
        Start slideshow
      </a>
      <div id="toast" role="status"></div>
    </div>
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
          <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt={`Photo by ${p.guest_name}`} />
          <span>{p.guest_name}</span>
          <form method="post" action={`/host/events/${event.id}/review/${p.id}/approve`}>
            <button type="submit" class="secondary">
              Approve
            </button>
          </form>
          <form method="post" action={`/host/events/${event.id}/review/${p.id}/delete`}>
            <button type="submit" class="danger">
              Delete
            </button>
          </form>
        </div>
      ))}
    </div>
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

function GuestPageCard({ event, hasPhotos }: { event: HostEvent; hasPhotos: boolean }) {
  return (
    <div class="card">
      <h2>Guest page</h2>
      <form method="post" action={`/host/events/${event.id}/welcome`} class="welcome-form">
        <label>
          Welcome note{" "}
          <textarea name="note" maxlength={WELCOME_NOTE_MAX} rows={3}>
            {event.welcome_note ?? ""}
          </textarea>
        </label>
        <p class="note">Up to {WELCOME_NOTE_MAX} characters.</p>
        <CoverPicker event={event} hasPhotos={hasPhotos} />
        <button type="submit" class="secondary">
          Save
        </button>
      </form>
    </div>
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
          Invite a guest <input type="email" name="email" required autocomplete="off" />
        </label>
        <button type="submit" class="secondary">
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
        <button type="submit" class="secondary">
          {isProtected ? "Change password" : "Save password"}
        </button>
      </div>
      <p class="note">Guests need the link and the password. If you forget it, set a new one.</p>
    </form>
  );
}

function ExtendForm({ event }: { event: HostEvent }) {
  if (event.extended) return null;
  const extendedUntil = formatEventDate(new Date(event.expires_at + EVENT_LIFETIME_MS).toISOString().slice(0, 10));
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/extend`} class="extend">
        <button type="submit" class="secondary">
          Extend by 90 days
        </button>
      </form>
      <p class="note">Moves the expiry to {extendedUntil}. You can only do this once.</p>
    </>
  );
}

function SettingsCard({ event, invited }: { event: HostEvent; invited: string[] }) {
  return (
    <div class="card" id="settings-card">
      <h2>Settings</h2>
      {event.just_me === 1 ? null : (
        <SwitchForm
          event={event}
          path="faces"
          cls="faces"
          field="faces"
          label="Let guests find photos they're in"
          checked={event.faces_enabled === 1}
          note="Guests can choose to find photos of themselves. Nobody is matched unless they turn it on."
        />
      )}
      <SwitchForm
        event={event}
        path="just-me"
        cls="just-me"
        field="just_me"
        label="Just me"
        checked={event.just_me === 1}
        note="Only you can add photos. Everyone with the link can still view, download, like and comment."
      />
      {event.just_me === 1 ? null : (
        <SwitchForm
          event={event}
          path="approval"
          cls="approval"
          field="approval"
          label="Approve photos before guests see them"
          checked={event.approval_required === 1}
          note="New photos stay hidden from other guests until you approve them. Whoever uploaded a photo can still see it."
        />
      )}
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
      <ExtendForm event={event} />
    </div>
  );
}

function HostEventPage({ event, stats, pending, invited, hasPhotos, downloadSent }: HostEventProps) {
  return (
    <Layout title={event.name} head={raw(installHead(HOST_MANIFEST_PATH))} css={HOST_EVENT_CSS} bodyClass="host">
      <AppBar title={event.name} />
      <section class="event">
        <ShareCard event={event} downloadSent={downloadSent} />
        <p class="when">
          {formatEventDate(event.event_date)} · {stats.guests === 1 ? `1 ${event.just_me === 1 ? "visitor" : "guest"}` : `${stats.guests} ${event.just_me === 1 ? "visitors" : "guests"}`} · {photoCount(stats.photos)} · {formatExpiry(event.expires_at)}
        </p>
        {pending.length ? <ReviewCard event={event} pending={pending} /> : null}
        <GuestPageCard event={event} hasPhotos={hasPhotos} />
        <SettingsCard event={event} invited={invited} />
        <StatsCard stats={stats} justMe={event.just_me === 1} />
        <div class="card danger-zone">
          <h2>Danger zone</h2>
          <form method="post" action={`/host/events/${event.id}/revoke`} class="revoke">
            <button type="submit" class="danger">
              Revoke link
            </button>
          </form>
          <p class="note">Old link and QR code stop working. Photos stay.</p>
        </div>
      </section>
      <dialog id="cover-sheet" class="sheet" aria-labelledby="cover-title">
        <div class="sheet-header">
          <h2 id="cover-title">Cover photo</h2>
          <button type="button" class="secondary text cancel">
            Close
          </button>
        </div>
        <button type="button" class="secondary" id="cover-none">
          No cover
        </button>
        <div class="cover-grid" id="cover-grid"></div>
      </dialog>
      <dialog id="revoke-sheet" class="sheet" aria-labelledby="revoke-title">
        <h2 id="revoke-title">Revoke this link?</h2>
        <p class="hint">The old link and QR code will stop working for everyone who has them. Photos stay.</p>
        <button type="button" id="revoke-confirm" class="danger">
          Yes, revoke it
        </button>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </dialog>
      <InlineScript code={hostEventScript(event)} />
    </Layout>
  );
}

async function hostEventPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, extended, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, approval_required, invite_only, just_me FROM events WHERE id = ? AND host_email = ?`)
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
  return renderPage(<HostEventPage event={event} stats={stats} pending={pending} invited={invited} hasPhotos={hasPhotos} downloadSent={downloadSent} />);
}

function hostEventScript(event: { id: number; share_token: string }): string {
  return `
${HOST_SHEETS_SCRIPT}
const coverChange = document.getElementById("cover-change");
if (coverChange) {
  const coverSheet = document.getElementById("cover-sheet");
  const coverGrid = document.getElementById("cover-grid");
  const welcomeForm = document.querySelector(".welcome-form");
  const photoBase = "/e/${event.share_token}/photos/";
  let loaded = 0;
  let more = true;
  let loading = false;
  async function loadCovers() {
    if (loading || !more) return;
    loading = true;
    const res = await fetch("/host/events/${event.id}/cover-photos?offset=" + loaded);
    loading = false;
    if (!res.ok) return;
    const page = await res.json();
    more = page.more;
    loaded += page.ids.length;
    for (const id of page.ids) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "tile";
      tile.setAttribute("aria-label", "Use this photo");
      if (id === welcomeForm.cover.value) tile.setAttribute("aria-current", "true");
      const img = document.createElement("img");
      img.src = photoBase + id + "/thumb";
      img.alt = "";
      img.loading = "lazy";
      tile.append(img);
      tile.addEventListener("click", () => chooseCover(id));
      coverGrid.append(tile);
    }
    if (more && coverGrid.scrollHeight <= coverGrid.clientHeight) loadCovers();
  }
  function chooseCover(id) {
    welcomeForm.cover.value = id;
    coverSheet.close();
    welcomeForm.requestSubmit();
  }
  welcomeForm.addEventListener("click", (e) => {
    if (!e.target.closest("#cover-change")) return;
    openSheet(coverSheet);
    loadCovers();
  });
  document.getElementById("cover-none").addEventListener("click", () => chooseCover(""));
  coverGrid.addEventListener("scroll", () => {
    if (coverGrid.scrollTop + coverGrid.clientHeight >= coverGrid.scrollHeight - 200) loadCovers();
  });
}
const revokeForm = document.querySelector(".revoke");
const revokeSheet = document.getElementById("revoke-sheet");
revokeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  openSheet(revokeSheet);
});
document.getElementById("revoke-confirm").addEventListener("click", () => revokeForm.submit());
const toast = document.getElementById("toast");
let toastTimer;
function showToast(text) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1500);
}
async function saveInPlace(form, refresh) {
  const buttons = form.querySelectorAll("button");
  for (const b of buttons) b.disabled = true;
  try {
    const res = await fetch(form.action, { method: "POST", body: new FormData(form), redirect: "follow" });
    if (!res.ok || !res.url.includes("/host/events/")) throw new Error("save failed");
    const page = new DOMParser().parseFromString(await res.text(), "text/html");
    refresh(page);
    showToast("Saved");
  } catch {
    showToast("Couldn't save. Try again.");
  }
  for (const b of buttons) b.disabled = false;
}
const settingsCard = document.getElementById("settings-card");
settingsCard.addEventListener("submit", (e) => {
  if (e.target.classList.contains("extend")) return;
  e.preventDefault();
  saveInPlace(e.target, (page) => { settingsCard.innerHTML = page.getElementById("settings-card").innerHTML;
    document.getElementById("pw-note").innerHTML = page.getElementById("pw-note").innerHTML;
  });
});
settingsCard.addEventListener("change", (e) => {
  const form = e.target.form;
  if (e.target.getAttribute("role") !== "switch") return;
  if (!form.classList.contains("protect")) return form.requestSubmit();
  const pw = form.querySelector(".pw");
  const field = pw.querySelector("input");
  if (!e.target.checked) return form.requestSubmit();
  pw.hidden = false;
  field.disabled = false;
  field.required = true;
  field.focus();
});
const welcomeFormEl = document.querySelector(".welcome-form");
welcomeFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  saveInPlace(welcomeFormEl, (page) => {
    const row = page.querySelector(".cover-row");
    if (row) welcomeFormEl.querySelector(".cover-row").innerHTML = row.innerHTML;
  });
});
const readout = document.getElementById("hour-readout");
for (const bar of document.querySelectorAll(".hours .bar")) {
  const show = () => { readout.textContent = bar.dataset.label; };
  bar.addEventListener("mouseenter", show);
  bar.addEventListener("focus", show);
}
document.querySelector(".print").addEventListener("click", () => print());
document.querySelector(".copy").addEventListener("click", async (e) => {
  await navigator.clipboard.writeText(e.currentTarget.dataset.link);
  const toast = document.getElementById("toast");
  toast.textContent = "Copied";
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 1500);
});
if (navigator.share) {
  const button = document.querySelector(".share");
  button.hidden = false;
  button.addEventListener("click", () => {
    navigator.share({ title: button.dataset.name, text: button.dataset.name, url: button.dataset.link }).catch(() => {});
  });
}
`;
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
          Event name <input type="text" name="name" value={values.name} maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" value={values.date} required />
        </label>
        <ModeChoice />
        <button type="submit">Create event</button>
      </form>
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
.who { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8125rem; }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
.new-sheet-hint { margin: 0 0 var(--space-sm); color: var(--muted); }
@media (min-width: 900px) {
  a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); margin-bottom: var(--space-md); border-radius: var(--radius-control); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
  .who { max-width: 20rem; }
}
`;

const NEW_SHEET_SCRIPT = `
${HOST_SHEETS_SCRIPT}
const newSheet = document.getElementById("new-sheet");
for (const opener of document.querySelectorAll("a.fab, a.new-event")) opener.addEventListener("click", (e) => {
  e.preventDefault();
  openSheet(newSheet);
  newSheet.querySelector("input").focus();
});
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
        <h2 id="new-title">New event</h2>
        <p class="new-sheet-hint">You'll get a link and a QR code to share.</p>
        <label>
          Event name <input type="text" name="name" maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" value={new Date().toISOString().slice(0, 10)} required />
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

function HostHomePage({ email, events }: { email: string; events: EventCard[] }) {
  const account = (
    <form method="post" action="/logout" class="account">
      <span class="who" title={`Signed in as ${email}`}>
        {email}
      </span>
      <button type="submit" class="secondary">
        Sign out
      </button>
    </form>
  );
  return (
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH))} css={HOST_HOME_CSS} bodyClass="host">
      <AppBar title="Your events" right={account} />
      <a class="new-event" href="/host/new">
        New event
      </a>
      {events.length ? (
        <div class="events">
          {events.map((event) => (
            <EventRow event={event} />
          ))}
        </div>
      ) : (
        <p class="empty">No events yet</p>
      )}
      <a class="fab" href="/host/new" aria-label="New event">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      </a>
      <NewEventSheet />
      <InlineScript code={NEW_SHEET_SCRIPT} />
    </Layout>
  );
}

async function hostPage(email: string, env: Env): Promise<Response> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS},
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id) AS photo_count,
      (SELECT id FROM photos WHERE event_id = events.id AND approved = 1 ORDER BY created_at DESC, rowid DESC LIMIT 1) AS cover_id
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
  const inviteRemoveMatch = INVITE_REMOVE_PATH_PATTERN.exec(path);
  if (inviteRemoveMatch && isPost) return removeInvite(request, env, inviteRemoveMatch[1]!);
  return null;
}
