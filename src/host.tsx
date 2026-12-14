import { raw } from "hono/html";
import { BACK_ICON, CAMERA_ICON, CARDS_ICON, CHECK_CIRCLE_ICON, CHEVRON_ICON, CLOCK_ICON, COPY_ICON, EXTEND_ICON, EYE_ICON, FACE_ICON, LOCK_ICON, NOTE_ICON, PALETTE_ICON, PERSON_ICON, PRINT_ICON, QR_ICON, SHARE_ICON, SLIDESHOW_ICON, TARGET_ICON, UNLINK_ICON, ZIP_ICON } from "./icons";
import type { Child } from "hono/jsx";
import { FROM_ADDRESS, sessionEmail, randomToken } from "./auth";
import { slug } from "./photos";
import { HOST_MANIFEST_PATH, SHARE_ORIGIN, badRequest, formatCount, formatEventDate, installHead, lastPhotoLine, notFound, photoCount, qrSvg, untilEvent } from "./html";
import { clientScriptUrl } from "./client-scripts";
import { Layout, renderPage, SheetHeader } from "./layout";
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, newShareToken } from "./access";
import { EVENT_COLUMNS, EVENT_LIFETIME_MS, daysLeft, downloadLink, type EventRow } from "./expiry";
import { MESSAGES_CSS, MessagesSheet, type MessageEvent } from "./messages";
import { CHALLENGE_SECTION_CSS, ChallengeSection, challengeRoute, hostChallenges } from "./challenges";
import { INVITES_PATH_PATTERN, INVITE_ONLY_PATH_PATTERN, INVITE_REMOVE_PATH_PATTERN, addInvite, removeInvite, setInviteOnly } from "./invites";
import { REVEAL_CSS, RevealForm, RevealTime, parseReveal } from "./reveal";
import { WRAPPERS, WRAPPER_CSS, WRAPPER_PATH_PATTERN, WrapperSheet, parseWrapper, setWrapper } from "./wrapper";
import { CARDS_PATH_PATTERN, KIT_LINE_PATH_PATTERN, QR_FILE_PATH_PATTERN, cardsPage, qrFile, setKitLine } from "./print-kit";
import { Toast } from "./toast";
import { StatsCard, eventStats, type EventStats } from "./stats";

const HOST_THEME_COLOUR = WRAPPERS.cobalt.fill;

export async function removePhoto(env: Env, event: EventRow, id: string): Promise<Response> {
  const [, , , , , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?").bind(event.id, id),
    env.DB.prepare("DELETE FROM photo_reports WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photo_uploaders WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM likes WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?)").bind(id, event.id),
    env.DB.prepare("DELETE FROM photos WHERE id = ? AND event_id = ?").bind(id, event.id),
  ]);
  if (deleted!.meta.changes === 0) return notFound();
  await env.PHOTOS.delete([`events/${event.id}/${id}/original`, `events/${event.id}/${id}/thumb`, `events/${event.id}/${id}/display`]);
  return new Response(null, { status: 204 });
}


export function AppBar({ title, right, count, dateline, lastPhoto }: { title: string; right?: Child; count?: number; dateline?: string; lastPhoto?: string }) {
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
      {lastPhoto ? <p class="last-photo">{lastPhoto}</p> : null}
      {right}
    </header>
  );
}


// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}
const DETAILS_PATH_PATTERN = /^\/host\/events\/(\d+)\/details$/;
const WELCOME_PATH_PATTERN =/^\/host\/events\/(\d+)\/welcome$/;
const CHECKLIST_PATH_PATTERN = /^\/host\/events\/(\d+)\/checklist$/;
const CHECKLIST_ITEMS = [
  { key: "note", label: "Add a welcome note", auto: true },
  { key: "kit", label: "Print the kit", auto: false },
  { key: "invite", label: "Send the invite message", auto: false },
  { key: "upload", label: "Try an upload", auto: true },
  { key: "slideshow", label: "Test the slideshow on the venue screen", auto: false },
] as const;
const WELCOME_NOTE_MAX = 280;
const WELCOME_NOTE_NEAR = 250;
const WELCOME_SIGNATURE_MAX = 40;
const COVER_PHOTOS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cover-photos$/;
const COVER_PAGE_SIZE = 30;
const JUST_ME_PATH_PATTERN = /^\/host\/events\/(\d+)\/just-me$/;
const APPROVAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/approval$/;
const REVIEW_PATH_PATTERN = /^\/host\/events\/(\d+)\/review\/(all|[0-9a-f-]{36})\/(approve|delete)$/;
const HOST_REPORT_PATH_PATTERN = /^\/host\/events\/(\d+)\/reports\/([0-9a-f-]{36})\/(keep|delete)$/;
const DOWNLOAD_LINK_PATH_PATTERN = /^\/host\/events\/(\d+)\/download-link$/;
const HOST_PASSWORD_PATH_PATTERN = /^\/host\/events\/(\d+)\/password$/;
type EventCard = EventRow & { photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

function EventRow({ event }: { event: EventCard }) {
  const photos = photoCount(event.photo_count);
  const isExpired = event.expires_at <= Date.now();
  const until = untilEvent(event.event_date);
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return (
    <div class={isExpired ? "row-wrap" : "row-wrap has-copy"}>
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
          {formatEventDate(event.event_date)} · {until ? `${until} · ` : ""}
          {photos}
        </small>
        {event.waiting_count > 0 ? <small class="waiting">{event.waiting_count} waiting</small> : null}
        {isExpired ? <small class="stamp">Expired</small> : <small class="left">{daysLeft(event.expires_at).text}</small>}
      </span>
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </a>
      {isExpired ? null : (
        <button type="button" class="copy-row" data-link={link} aria-label={`Copy link for ${event.name}`}>
          Copy
        </button>
      )}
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
  welcome_signature: string | null;
  checklist_done: string;
  approval_required: number;
  just_me: number;
  invite_only: number;
  reveal_mode: string;
  reveal_at: number | null;
};
type PendingPhoto = { id: string; guest_name: string };
type ReportedPhoto = { id: string; guest_name: string; reports: number };

type HostEventProps = {
  event: HostEvent;
  stats: EventStats;
  pending: PendingPhoto[];
  reported: ReportedPhoto[];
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
.cover-hero:empty { display: none; }
.cover-hero img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cover-hero .change-cover { position: absolute; right: 8px; bottom: 8px; width: auto; min-height: 36px; margin: 0; padding: 0 12px; border: 0; border-radius: 999px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 14px; font-weight: 600; }
.cover-hero .cover-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; width: 100%; height: 100%; margin: 0; border: 2px dashed var(--line); border-radius: 0; background: transparent; color: var(--muted); font-weight: 600; box-sizing: border-box; }
.cover-hero .cover-empty svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 16px 0 0; color: var(--muted); }
.event-row .extend-soon { flex: 1 1 100%; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); font: inherit; text-align: left; text-decoration: underline; }
.event-row .guest-count { flex: 1; white-space: nowrap; }
.event-row a.pill { width: auto; margin: 0; min-height: 48px; padding: 0 20px; }
.appbar .counter { flex: none; padding: 2px 8px; border-radius: var(--radius-counter); background: var(--counter-black); color: var(--print-white); font: 700 1.25rem/1.3 var(--font-counter); }
.appbar .last-photo { flex: 1 0 100%; grid-column: 1 / -1; order: 4; margin: 0; font-size: 0.8125rem; opacity: 0.7; }
.appbar .dateline { flex: 1 0 100%; grid-column: 1 / -1; order: 3; margin: 0; font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85; }
.appbar:has(.counter) h1 { min-width: 0; }
.appbar:has(.counter) .counter { grid-column: 3; }
.appbar:has(.counter) { flex-wrap: wrap; background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); backdrop-filter: none; -webkit-backdrop-filter: none; }
.appbar:has(.counter) .back { color: var(--print-white); }
.sharecard .group { border-radius: 12px; background: var(--raised); border: 1px solid var(--line); overflow: hidden; margin-bottom: 16px; }
.sharecard .linkrow { flex-wrap: nowrap; min-height: 48px; margin: 0; padding-left: 16px; }
.sharecard .linkrow .link { flex: 1 1 auto; cursor: pointer; box-sizing: border-box; min-height: 44px; padding-block: 10px; }
.linkrow .link.open { white-space: normal; overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
.sharecard .group > .note { margin: 0; padding: 0 16px 8px; }
.sharecard form { margin: 0; }
.slideshow-device { display: flex; align-items: center; gap: 16px; margin-top: 8px; padding: 12px 16px 0; border-top: 1px solid var(--line); }
.slideshow-device .slideshow-qr { flex: none; width: 96px; height: 96px; background: #fff; border-radius: 8px; padding: 4px; box-sizing: border-box; line-height: 0; }
.slideshow-device .slideshow-qr svg { width: 100%; height: 100%; }
.slideshow-device .slideshow-text { color: var(--muted); font-size: 0.875rem; margin: 0; overflow-wrap: anywhere; }
.settings-group { margin-bottom: 16px; }
.check-row { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border-top: 1px solid var(--line); font-weight: 600; }
.check-row:first-child { border-top: 0; }
.check-row button { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--fg); font: inherit; text-align: left; }
.check-row .tick { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border: 2px solid var(--muted); border-radius: 50%; font-size: 0.875rem; }
.check-row .tick.done { background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.check-row[data-done="1"] .title { color: var(--muted); }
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
.sharecard .action, #qr-sheet .action, #slideshow-sheet .action { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--link); font-family: inherit; font-size: 1rem; font-weight: 600; line-height: 1.3; text-align: left; text-decoration: none; }
#qr-sheet .action { margin-top: 8px; border-top: 0; }
#qr-sheet .action + .action { margin-top: 0; border-top: 1px solid var(--line); }
.action svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.action:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { .sharecard .action:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); } }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form:not(.check-row) > button:not(.action) { width: auto; padding-left: 20px; padding-right: 20px; }
}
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
  const guests = stats.guests === 1 ? `1 ${unit}` : `${formatCount(stats.guests)} ${unit}s`;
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
        ) : null}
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
          {raw(NOTE_ICON)}
          Messages
        </button>
        <button type="button" class="secondary action" id="slideshow-open" data-sheet="slideshow-sheet">
          {raw(SLIDESHOW_ICON)}
          Slideshow
        </button>
        <a class="secondary action" id="preview" href={`/e/${event.share_token}?preview=1`}>
          {raw(EYE_ICON)}
          See it as a guest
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
      <Toast />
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
      <a class="secondary action" id="download-qr" href={`/host/events/${event.id}/qr.svg`} download>
        {raw(QR_ICON)}
        Download QR code
      </a>
      <button type="button" class="secondary action" id="download-qr-png" data-src={`/host/events/${event.id}/qr.svg`} data-filename={`${slug(event.name, "event")}-qr.png`}>
        {raw(QR_ICON)}
        Download QR as PNG
      </button>
    </dialog>
  );
}

function SlideshowSheet({ event }: { event: HostEvent }) {
  const slideshowLink = `${SHARE_ORIGIN}/e/${event.share_token}/slideshow`;
  return (
    <dialog id="slideshow-sheet" class="sheet" aria-labelledby="slideshow-title">
      <SheetHeader>
        <h2 id="slideshow-title">Slideshow</h2>
      </SheetHeader>
      <a class="action" id="slideshow" href={`/e/${event.share_token}/slideshow`}>
        {raw(SLIDESHOW_ICON)}
        Start slideshow
      </a>
      <div class="slideshow-device" id="slideshow-device">
        <div class="slideshow-qr" aria-label="QR code for the slideshow">{raw(qrSvg(slideshowLink))}</div>
        <p class="slideshow-text">Or scan to open it on the venue screen: <span class="slideshow-url">{slideshowLink.replace("https://", "")}</span></p>
      </div>
    </dialog>
  );
}

function ReviewCard({ event, pending }: { event: HostEvent; pending: PendingPhoto[] }) {
  return (
    <div class="card review">
      <h2>To review ({formatCount(pending.length)})</h2>
      <form method="post" action={`/host/events/${event.id}/review/all/approve`}>
        <button type="submit" class="secondary">
          Approve all
        </button>
      </form>
      {pending.map((p) => (
        <div class="pending-photo">
          <button type="button" class="view-pending" data-id={p.id} data-name={p.guest_name} aria-label={`View photo by ${p.guest_name}`}>
            <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" loading="lazy" decoding="async" />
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

function ReportedCard({ event, reported }: { event: HostEvent; reported: ReportedPhoto[] }) {
  return (
    <div class="card review reported">
      <h2>Reported by guests ({formatCount(reported.length)})</h2>
      {reported.map((p) => (
        <div class="pending-photo">
          <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" width="56" height="56" loading="lazy" decoding="async" />
          <span>{p.guest_name}</span>
          <form method="post" action={`/host/events/${event.id}/reports/${p.id}/keep`}>
            <button type="submit" class="secondary" aria-label={`Keep photo by ${p.guest_name}`}>
              Keep
            </button>
          </form>
          <form method="post" action={`/host/events/${event.id}/reports/${p.id}/delete`}>
            <button type="submit" class="danger" aria-label={`Delete photo by ${p.guest_name}`}>
              Delete
            </button>
          </form>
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
      <p class="note">It’s removed for good. This can’t be undone.</p>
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
      <label>
        Signed{" "}
        <input type="text" name="signature" maxlength={WELCOME_SIGNATURE_MAX} value={event.welcome_signature ?? ""} placeholder="Maya & Theo" />
      </label>
      <p class="note">Optional. The note’s label reads “From Maya & Theo” instead of “From the hosts”.</p>
      <CoverPicker event={event} hasPhotos={hasPhotos} />
      <button type="submit">
        Save note
      </button>
    </form>
  );
}

function DetailsForm({ event }: { event: HostEvent }) {
  return (
    <form method="post" action={`/host/events/${event.id}/details`} class="details">
      <label>
        Event name <input type="text" name="name" value={event.name} autocapitalize="words" maxlength={EVENT_NAME_MAX} required />
      </label>
      <label>
        Date <input type="date" name="date" value={event.event_date} required />
      </label>
      <p class="note">Guests, emails and the print kit use the new name. The expiry date stays the same.</p>
      <button type="submit">Save</button>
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

function Checklist({ event, hasPhotos }: { event: HostEvent; hasPhotos: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const isBeforeEvent = event.event_date >= today;
  const ticked = event.checklist_done.split(",");
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  const items = CHECKLIST_ITEMS.map((item) => {
    const isAutoDone = item.key === "note" ? hasNote : item.key === "upload" ? hasPhotos : false;
    return { ...item, done: isAutoDone || ticked.includes(item.key) };
  });
  const isAllDone = items.every((item) => item.done);
  if (!isBeforeEvent || isAllDone) return null;
  return (
    <div class="settings-group" id="checklist">
      <h2 class="section-label">Before the day</h2>
      <div class="group">
        {items.map((item) => {
          const tick = (
            <span class={item.done ? "tick done" : "tick"} aria-hidden="true">
              {item.done ? "✓" : ""}
            </span>
          );
          if (item.auto) {
            return (
              <div class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
                {tick}
                <span class="title">{item.label}</span>
              </div>
            );
          }
          return (
            <form method="post" action={`/host/events/${event.id}/checklist`} class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
              <input type="hidden" name="item" value={item.key} />
              <input type="hidden" name="done" value={item.done ? "0" : "1"} />
              <button type="submit" aria-pressed={item.done ? "true" : "false"}>
                {tick}
                <span class="title">{item.label}</span>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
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
        <SettingRow sheet="details-sheet" icon={EXTEND_ICON} title="Name and date" value={formatEventDate(event.event_date)} />
        <SettingRow sheet="join-sheet" icon={LOCK_ICON} title="Who can join" value={joinValue(event)} />
        <SettingRow sheet="reveal-sheet" icon={CLOCK_ICON} title="When guests see photos" value={revealValue(event)} />
        {isEveryoneAdding ? <SettingRow sheet="approval-sheet" icon={CHECK_CIRCLE_ICON} title="Approve photos first" value={onOff(event.approval_required === 1)} /> : null}
        {isEveryoneAdding ? <SettingRow sheet="faces-sheet" icon={FACE_ICON} title="Let guests find photos they’re in" value={onOff(event.faces_enabled === 1)} /> : null}
        <SettingRow sheet="just-me-sheet" icon={PERSON_ICON} title="Just me" value={onOff(event.just_me === 1)} />
      </div>
    </div>
  );
}

function SettingsSheets({ event, invited, hasPhotos, challenges }: { event: HostEvent; invited: string[]; hasPhotos: boolean; challenges: HostEventProps["challenges"] }) {
  const isEveryoneAdding = event.just_me !== 1;
  return (
    <div id="settings-sheets">
      <SettingSheet id="details-sheet" title="Name and date">
        <DetailsForm event={event} />
      </SettingSheet>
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
        <SettingSheet id="faces-sheet" title="Let guests find photos they’re in">
          <SwitchForm
            event={event}
            path="faces"
            cls="faces"
            field="faces"
            label="Let guests find photos they’re in"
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
        <p class="hint">Printed QR codes and shared links will stop working. Guests will need the new link.</p>
        <form method="post" action={`/host/events/${event.id}/revoke`} class="revoke">
          <button type="submit" id="revoke-confirm" class="danger">
            Revoke and make a new link
          </button>
        </form>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </dialog>
    </div>
  );
}

function HostEventPage({ event, stats, pending, reported, invited, hasPhotos, lastPhotoAt, downloadSent, challenges }: HostEventProps & { lastPhotoAt: number | null }) {
  return (
    <Layout title={event.name} head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_EVENT_CSS + WRAPPER_CSS + MESSAGES_CSS + CHALLENGE_SECTION_CSS + REVEAL_CSS} bodyClass="host">
      <AppBar title={event.name} count={stats.photos} dateline={`${formatEventDate(event.event_date)} · ${daysLeft(event.expires_at).text}`} lastPhoto={lastPhotoAt === null ? undefined : lastPhotoLine(lastPhotoAt)} />
      <section class="event">
        {reported.length ? <ReportedCard event={event} reported={reported} /> : null}
        <EventHeader event={event} stats={stats} hasPhotos={hasPhotos} />
        <Checklist event={event} hasPhotos={hasPhotos} />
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
      <SlideshowSheet event={event} />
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
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, extended, faces_enabled, password_hash IS NOT NULL AS protected, cover_photo_id, welcome_note, welcome_signature, checklist_done, approval_required, invite_only, just_me, reveal_mode, reveal_at FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<HostEvent>();
  if (!event) return notFound();
  const latest = await env.DB.prepare("SELECT MAX(created_at) AS at FROM photos WHERE event_id = ? AND approved = 1").bind(event.id).first<{ at: number | null }>();
  const lastPhotoAt = latest?.at ?? null;
  const hasPhotos = lastPhotoAt !== null;
  const pending = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
  const reported = (
    await env.DB.prepare(
      "SELECT photos.id, photos.guest_name, COUNT(*) AS reports FROM photo_reports JOIN photos ON photos.id = photo_reports.photo_id WHERE photos.event_id = ? AND photo_reports.resolved_at IS NULL GROUP BY photos.id ORDER BY MIN(photo_reports.created_at)",
    )
      .bind(event.id)
      .all<ReportedPhoto>()
  ).results;
  const invited = event.invite_only
    ? (await env.DB.prepare("SELECT email FROM invites WHERE event_id = ? ORDER BY created_at, email").bind(event.id).all<{ email: string }>()).results.map((i) => i.email)
    : [];
  const stats = await eventStats(env, event.id);
  const downloadSent = new URL(request.url).searchParams.get("download") === "sent";
  const challenges = await hostChallenges(env, event.id);
  return renderPage(<HostEventPage event={event} stats={stats} pending={pending} reported={reported} invited={invited} hasPhotos={hasPhotos} lastPhotoAt={lastPhotoAt} downloadSent={downloadSent} challenges={challenges} />);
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

async function resolveReport(request: Request, env: Env, id: string, photoId: string, action: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ? AND host_email = ?`).bind(id, email).first<EventRow>();
  if (!event) return notFound();
  const back = new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
  if (action === "delete") {
    const removed = await removePhoto(env, event, photoId);
    return removed.status === 204 ? back : removed;
  }
  const kept = await env.DB.prepare(
    "UPDATE photo_reports SET resolved_at = ? WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?) AND resolved_at IS NULL",
  )
    .bind(Date.now(), photoId, event.id)
    .run();
  return kept.meta.changes === 0 ? notFound() : back;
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

async function setDetails(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  if (!name) return badRequest("Please enter an event name.");
  if (name.length > EVENT_NAME_MAX) return badRequest(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  if (!isRealDate(date)) return badRequest("Please enter a valid event date.");
  const updated = await env.DB.prepare("UPDATE events SET name = ?, event_date = ? WHERE id = ? AND host_email = ?").bind(name, date, id, email).run();
  if (updated.meta.changes === 0) return notFound();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setChecklist(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const event = await env.DB.prepare("SELECT checklist_done FROM events WHERE id = ? AND host_email = ?").bind(id, email).first<{ checklist_done: string }>();
  if (!event) return notFound();
  const item = CHECKLIST_ITEMS.find((candidate) => candidate.key === form.get("item") && !candidate.auto);
  if (!item) return badRequest("Unknown checklist item.");
  const others = event.checklist_done.split(",").filter((key) => key !== "" && key !== item.key);
  const next = form.get("done") === "1" ? [...others, item.key] : others;
  await env.DB.prepare("UPDATE events SET checklist_done = ? WHERE id = ? AND host_email = ?").bind(next.join(","), id, email).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

async function setWelcome(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const note = String(form.get("note") ?? "").trim();
  if ([...note].length > WELCOME_NOTE_MAX) return badRequest(`The welcome note must be ${WELCOME_NOTE_MAX} characters or fewer.`);
  const signature = String(form.get("signature") ?? "").trim();
  if ([...signature].length > WELCOME_SIGNATURE_MAX) return badRequest(`The signature must be ${WELCOME_SIGNATURE_MAX} characters or fewer.`);
  const cover = String(form.get("cover") ?? "");
  const updated = await env.DB.prepare(
    `UPDATE events SET welcome_note = ?, welcome_signature = ?, cover_photo_id = (SELECT id FROM photos WHERE id = ? AND event_id = events.id)
    WHERE id = ? AND host_email = ?`,
  )
    .bind(note || null, signature || null, cover, id, email)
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
  if (!sent.ok) return badRequest("We couldn’t send the email. Please try again.", 502);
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
  if (!date) return newEventPage("Please choose the event date.", values, 400, "date");
  if (!isRealDate(date)) return newEventPage("Please enter a valid event date.", values, 400, "date");

  const justMe = form.get("mode") === "just-me" ? 1 : 0;
  const now = Date.now();
  const created = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(email, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS, justMe)
    .first<{ id: number }>();
  const flash = `event_created=1; Path=/host/events/${created!.id}; Max-Age=60; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers: { location: `/host/events/${created!.id}`, "set-cookie": flash } });
}

function NewEventPage({ error, field, values }: { error: string; field: "name" | "date"; values: { name: string; date: string } }) {
  const nameError = error && field === "name" ? error : "";
  const dateError = error && field === "date" ? error : "";
  return (
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} bodyClass="host">
      <AppBar title="New event" />
      <form method="post" action="/host" class="card">
        <label>
          Event name{" "}
          <input
            type="text"
            name="name"
            autofocus={!error || field === "name"}
            enterkeyhint="next"
            autocapitalize="words"
            value={values.name}
            maxlength={EVENT_NAME_MAX}
            required
            aria-invalid={nameError ? "true" : undefined}
            aria-describedby={nameError ? "name-error" : undefined}
          />
        </label>
        {nameError ? (
          <p id="name-error" class="field-error" role="alert">
            {nameError}
          </p>
        ) : null}
        <label>
          Date{" "}
          <input
            type="date"
            name="date"
            value={values.date}
            data-default-today={error ? undefined : ""}
            autofocus={field === "date" && !!error}
            required
            aria-invalid={dateError ? "true" : undefined}
            aria-describedby={dateError ? "date-error" : undefined}
          />
        </label>
        {dateError ? (
          <p id="date-error" class="field-error" role="alert">
            {dateError}
          </p>
        ) : null}
        <ModeChoice />
        <button type="submit">Create event</button>
      </form>
      <script type="module" src={clientScriptUrl("new-event")} />
    </Layout>
  );
}

function newEventPage(error = "", values = { name: "", date: new Date().toISOString().slice(0, 10) }, status = 200, field: "name" | "date" = "name"): Promise<Response> {
  return renderPage(<NewEventPage error={error} field={field} values={values} />, status);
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
body.host .row-wrap { position: relative; }
body.host .has-copy a.row { padding-right: 96px; }
body.host .copy-row { position: absolute; right: 28px; top: 50%; transform: translateY(-50%); min-width: 44px; min-height: 44px; padding: 0 var(--space-sm); border: 1px solid var(--line); border-radius: var(--radius-pill); background: var(--bg); color: var(--link); font-weight: 700; }
body.host a.row .cover.letter { color: var(--print-white); }
body.host a.row .text small:not(.stamp) { font-size: 1rem; line-height: 1.5; }
body.host a.row .text small.waiting { align-self: flex-start; padding: 0 var(--space-sm); border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; }
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-md); }
  body.host a.row { flex-direction: column; align-items: stretch; gap: 0; padding: 0; overflow: hidden; }
  body.host a.row .cover { width: 100%; height: auto; aspect-ratio: 16 / 9; font-size: 3rem; }
  body.host a.row .text { padding: var(--space-md); }
  body.host a.row .chev { display: none; }
  body.host .has-copy a.row { padding-right: 0; }
  body.host .copy-row { right: var(--space-sm); top: var(--space-sm); transform: none; }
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
        <p class="new-sheet-hint">You’ll get a link and a QR code to share.</p>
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
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_HOME_CSS} bodyClass="host">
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
      <Toast />
      <script type="module" src={clientScriptUrl("host-home")} />
    </Layout>
  );
}

async function hostPage(email: string, env: Env): Promise<Response> {
  const events = await env.DB.prepare(
    `SELECT ${EVENT_COLUMNS}, created_at,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 1) AS photo_count,
      (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND approved = 0) AS waiting_count,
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
  const kitLineMatch = KIT_LINE_PATH_PATTERN.exec(path);
  if (kitLineMatch && isPost) return setKitLine(request, env, kitLineMatch[1]!);
  const qrFileMatch = QR_FILE_PATH_PATTERN.exec(path);
  if (qrFileMatch && isGet) return qrFile(request, env, qrFileMatch[1]!);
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
  const reportMatch = HOST_REPORT_PATH_PATTERN.exec(path);
  if (reportMatch && isPost) return resolveReport(request, env, reportMatch[1]!, reportMatch[2]!, reportMatch[3]!);
  const coverPhotosMatch = COVER_PHOTOS_PATH_PATTERN.exec(path);
  if (coverPhotosMatch && isGet) return coverPhotos(request, env, coverPhotosMatch[1]!);
  const detailsMatch = DETAILS_PATH_PATTERN.exec(path);
  if (detailsMatch && isPost) return setDetails(request, env, detailsMatch[1]!);
  const checklistMatch = CHECKLIST_PATH_PATTERN.exec(path);
  if (checklistMatch && isPost) return setChecklist(request, env, checklistMatch[1]!);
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
