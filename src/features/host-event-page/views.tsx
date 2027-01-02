import type { Child } from "hono/jsx";
import { ALBUM_ICON, CAMERA_ICON, CARDS_ICON, COPY_ICON, EYE_ICON, MAIL_ICON, PEN_ICON, PRINT_ICON, QR_ICON, SHARE_ICON, SLIDESHOW_ICON } from "../../icons";
import { slug } from "../../core/photos";
import { HOST_MANIFEST_PATH, formatCount, formatEventDates, installHead, lastPhotoLine, qrSvg, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout, SheetHeader } from "../../core/layout";
import { daysLeft } from "../expiry";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import { Toast } from "../../core/toast";
import { StatsCard, type EventCounts, type EventStats } from "../stats";
import { canExtend, hasPaidFeatures } from "../../core/event";
import { hasStarted, startWords, TRY_OUT_PHOTOS } from "../../core/event-start";
import { EXTENSION_DAYS } from "../../core/kept-days";
import { AppBar, BACK_TO_EVENTS, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { HOST_EVENT_CSS } from "./styles";
import { HOST_PAGES, hostPagePath, type HostPage } from "../../core/host-pages";
import { Checklist, DangerGroup, LookGroup, SettingsGroup } from "./settings";
import { eventSettings } from "./settings-list";
import { SettingsSheets } from "./settings-sheets";
import { CoverSheet } from "./cover-sheet";

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}

type HostEventProps = {
  event: OwnedEvent;
  page: HostPage;
  counts: EventCounts;
  storedPhotos: number;
  // Only the Stats page loads these.
  stats: EventStats | null;
  hasPhotos: boolean;
  lastPhotoAt: number | null;
  url: URL;
  country: string | undefined;
  parts: HostEventPageParts[];
  spots: HostEventPageSpots[];
  assistants: Child[];
};

function CoverButton({ event }: { event: OwnedEvent }) {
  const coverId = event.cover_photo_id;
  const label = coverId ? "Change the cover photo" : "Add a cover photo";
  return (
    <button type="button" id="cover-change-hero" class={coverId ? undefined : "no-cover"} aria-haspopup="dialog" aria-label={label}>
      {coverId ? <img src={`/e/${event.share_token}/photos/${coverId}/thumb`} alt="" /> : raw(CAMERA_ICON)}
      {coverId ? <span class="badge">{raw(PEN_ICON)}</span> : null}
    </button>
  );
}

function CoverSlot({ event, hasPhotos }: { event: OwnedEvent; hasPhotos: boolean }) {
  return <div id="cover-slot">{event.cover_photo_id || hasPhotos ? <CoverButton event={event} /> : null}</div>;
}

function KeepLongerButton({ event }: { event: OwnedEvent }) {
  if (canExtend(event)) {
    return (
      <button type="button" class="extend-soon" data-sheet="extend-sheet">
        Extend by {EXTENSION_DAYS} days
      </button>
    );
  }
  return (
    <button type="button" class="extend-soon" data-sheet="upgrade-sheet">
      Upgrade to keep it longer
    </button>
  );
}

function EventHeader({ event, counts, parts }: { event: OwnedEvent; counts: EventCounts; parts: HostEventPageParts[] }) {
  const unit = event.just_me === 1 ? "visitor" : "guest";
  const guests = counts.guests === 1 ? `1 ${unit}` : `${formatCount(counts.guests)} ${unit}s`;
  const countLines = parts.flatMap((part) => part.guestCountInHeader?.(event, counts.counted, guests) ?? []);
  const guestCount = countLines[0] ?? guests;
  const isClose = daysLeft(event.expires_at).soon;
  return (
    <div class="event-header">
      {isClose && !event.extended ? <KeepLongerButton event={event} /> : null}
      <span class="guest-count">{guestCount}</span>
    </div>
  );
}

function NotStartedCard({ event }: { event: OwnedEvent }) {
  if (hasStarted(event)) return null;
  const whoAdds = event.just_me === 1 ? "you can add" : "you and your guests can add";
  return (
    <div class="sharecard" id="not-started">
      <h2 class="section-label">Not started yet</h2>
      <p class="lead">{startWords(event)}</p>
      <p class="note">
        Until the day before, {whoAdds} up to {TRY_OUT_PHOTOS} photos in all, to try it out.
      </p>
      <p class="note" id="start-now">To start now, change the date to today in Edit event.</p>
    </div>
  );
}

function ShareGroup({ event, parts }: { event: OwnedEvent; parts: HostEventPageParts[] }) {
  const link = `${originFor(event)}/e/${event.share_token}`;
  return (
    <div class="sharecard" id="share">
      <h2 class="section-label">Share with guests</h2>
      <div class="group">
        <div class="share-buttons">
          <button type="button" class="copy icon" data-link={link} aria-label="Copy link">
            {raw(COPY_ICON)}
            Copy link
          </button>
          <button type="button" class="share icon" data-link={link} data-name={event.name} aria-label="Share" hidden>
            {raw(SHARE_ICON)}
            Share
          </button>
        </div>
        <div id="pw-note">
          {event.invite_only === 1 ? <p class="note">Only guests you’ve invited can get in</p> : null}
          {event.protected ? <p class="note">Guests will also need the password</p> : null}
          {event.invite_only === 1 ? (
            <button type="button" class="secondary action" id="invite-guest" data-sheet="join-sheet">
              {raw(MAIL_ICON)}
              Invite a guest
            </button>
          ) : null}
        </div>
        <a class="action" id="cards" href={`/host/events/${event.id}/cards`}>
          {raw(CARDS_ICON)}
          Print kit
        </a>
        <button type="button" class="secondary action" id="show-qr">
          {raw(QR_ICON)}
          Show QR code
        </button>
        {parts.map((part) => part.shareAction?.(event))}
        {hasPaidFeatures(event.plan) ? (
          <button type="button" class="secondary action" id="slideshow-open" data-sheet="slideshow-sheet">
            {raw(SLIDESHOW_ICON)}
            Slideshow
          </button>
        ) : (
          <button type="button" class="secondary action paid-only" data-sheet="upgrade-sheet" id="paid-features">
            {raw(SLIDESHOW_ICON)}
            <span>Slideshow and guestbook</span>
            <span class="plan-stamp">Paid plan</span>
          </button>
        )}
        <a class="secondary action" id="manage-photos" href={`/e/${event.share_token}`}>
          {raw(ALBUM_ICON)}
          Manage photos
        </a>
        <a class="secondary action" id="preview" href={`/e/${event.share_token}?preview=1`}>
          {raw(EYE_ICON)}
          See it as a guest
        </a>
      </div>
    </div>
  );
}

function QrSheet({ event }: { event: OwnedEvent }) {
  const link = `${originFor(event)}/e/${event.share_token}`;
  const short = shortLink(link);
  const pathAt = short.indexOf("/e/");
  return (
    <dialog id="qr-sheet" class="sheet" aria-labelledby="qr-title">
      <SheetHeader>
        <h2 id="qr-title">QR code</h2>
      </SheetHeader>
      <div class="qr">
        <div class="tile" role="img" aria-label="QR code for the event link">
          {raw(qrSvg(link))}
        </div>
      </div>
      <span class="link" data-link={link} data-short={short} role="button" tabindex={0} aria-expanded="false" title={link}>
        <span class="link-host">{short.slice(0, pathAt)}</span>
        <span class="link-path">{short.slice(pathAt)}</span>
      </span>
      <button type="button" class="secondary action print">
        {raw(PRINT_ICON)}
        Print QR code
      </button>
      <button type="button" class="secondary action" id="download-qr-png" data-src={`/host/events/${event.id}/qr.svg`} data-filename={`${slug(event.name, "event")}-qr.png`}>
        {raw(QR_ICON)}
        Download QR code
      </button>
      <a class="secondary action" id="download-qr" href={`/host/events/${event.id}/qr.svg`} download>
        {raw(QR_ICON)}
        Download for a print shop (SVG)
      </a>
    </dialog>
  );
}

function venueScreenNote(event: OwnedEvent): string | null {
  if (event.invite_only === 1) return "This event is invite-only, so that link opens only for invited guests. To run the slideshow yourself, sign in on the venue screen and press Start slideshow there.";
  if (event.protected === 1) return "The venue screen will ask for the event’s password first.";
  return null;
}

function SlideshowSheet({ event }: { event: OwnedEvent }) {
  const slideshowLink = `${originFor(event)}/e/${event.share_token}/slideshow`;
  const note = venueScreenNote(event);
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
        <div class="slideshow-qr" role="img" aria-label="QR code for the slideshow">{raw(qrSvg(slideshowLink))}</div>
        <p class="slideshow-text">Or scan to open it on the venue screen: <span class="slideshow-url">{slideshowLink.replace("https://", "")}</span></p>
      </div>
      <div id="slideshow-note">{note ? <p class="note">{note}</p> : null}</div>
    </dialog>
  );
}

const PAGE_LABELS: Record<HostPage, string> = { share: "Share", "guest-page": "Look", settings: "Settings", stats: "Stats" };

function PageNav({ eventId, shareToken, current }: { eventId: number; shareToken: string; current: HostPage }) {
  return (
    <nav id="section-nav" aria-label="Event pages">
      <div class="tabs">
        {HOST_PAGES.map((page) => (
          <a href={hostPagePath(eventId, page)} aria-current={page === current ? "page" : undefined}>
            {PAGE_LABELS[page]}
          </a>
        ))}
      </div>
      <a class="pill" href={`/e/${shareToken}`} aria-label="Open event">
        Open
      </a>
    </nav>
  );
}

function PageContent({ event, page, counts, stats, hasPhotos, url, country, parts, spots, assistants }: HostEventProps) {
  if (page === "guest-page") return <LookGroup settings={eventSettings(event, parts, spots).look} notes={parts.map((part) => part.guestPageNote?.(event))} />;
  if (stats) return <StatsCard stats={stats} justMe={event.just_me === 1} hasLikes={event.likes_enabled === 1} hasComments={event.comments_enabled === 1} />;
  if (page === "settings") {
    const { settings, danger } = eventSettings(event, parts, spots);
    return (
      <>
        <SettingsGroup settings={settings} />
        <DangerGroup settings={danger} />
      </>
    );
  }
  return (
    <>
      {assistants}
      <EventHeader event={event} counts={counts} parts={parts} />
      {spots.map((spot) => spot.cardAfterHeader)}
      {parts.map((part) => part.cardAfterHeader?.(event, url, country, counts.counted, spots))}
      <ShareGroup event={event} parts={parts} />
      {spots.map((spot) => spot.cardAfterShare)}
      <NotStartedCard event={event} />
      <Checklist event={event} hasPhotos={hasPhotos} />
      {parts.map((part) => part.cardAfterChecklist?.(event, url, country, counts.counted, spots))}
    </>
  );
}

export function HostEventPage(props: HostEventProps) {
  const { event, page, counts, storedPhotos, hasPhotos, lastPhotoAt, url, country, parts, spots } = props;
  const partsCss = parts.map((part) => part.css ?? "").join("");
  return (
    <Layout title={`${PAGE_LABELS[page]} · ${event.name}`} head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_EVENT_CSS + partsCss} bodyClass="host">
      <AppBar title={event.name} back={BACK_TO_EVENTS} beforeTitle={page === "share" ? <CoverSlot event={event} hasPhotos={hasPhotos} /> : null} count={counts.photos} dateline={`${formatEventDates(event)} · ${daysLeft(event.expires_at).text}`} lastPhoto={lastPhotoAt === null ? null : lastPhotoLine(lastPhotoAt)} />
      <HostMain>
        <PageNav eventId={event.id} shareToken={event.share_token} current={page} />
        <section class="event">
          <PageContent {...props} />
          <SettingsSheets event={event} hasPhotos={hasPhotos} storedPhotos={storedPhotos} parts={parts} spots={spots} />
        </section>
        <Toast />
      </HostMain>
      <CoverSheet event={event} />
      <QrSheet event={event} />
      {hasPaidFeatures(event.plan) ? <SlideshowSheet event={event} /> : null}
      {spots.map((spot) => spot.sheetAtEnd)}
      {parts.map((part) => [part.sheet?.(event, url, country, spots), part.shareSheet?.(event)])}
      <script type="module" src={clientScriptUrl("host")} />
      {page === "share" ? <script type="module" src={clientScriptUrl("host-share")} /> : null}
      {page === "stats" ? <script type="module" src={clientScriptUrl("host-stats")} /> : null}
    </Layout>
  );
}
