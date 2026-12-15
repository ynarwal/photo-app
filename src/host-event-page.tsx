import { CAMERA_ICON, CARDS_ICON, COPY_ICON, EYE_ICON, NOTE_ICON, PRINT_ICON, QR_ICON, SHARE_ICON, SLIDESHOW_ICON, ZIP_ICON } from "./icons";
import { slug } from "./photos";
import { HOST_MANIFEST_PATH, SHARE_ORIGIN, formatCount, formatEventDate, installHead, lastPhotoLine, qrSvg, raw } from "./core/html";
import { clientScriptUrl } from "./core/client-scripts";
import { Layout, renderPage, SheetHeader, parseWrapper } from "./core/layout";
import { daysLeft } from "./expiry";
import { MESSAGES_CSS, MessagesSheet, type MessageEvent } from "./messages";
import { CHALLENGE_SECTION_CSS, hostChallenges } from "./challenges";
import { REVEAL_CSS } from "./reveal";
import type { OwnedEvent } from "./core/host-session";
import { WRAPPER_CSS, WrapperSheet } from "./wrapper";
import { Toast } from "./core/toast";
import { StatsCard, eventStats, type EventStats } from "./stats";
import { GUEST_LIMITS, hasPaidFeatures, planLine } from "./plans";
import { AppBar, HOST_THEME_COLOUR } from "./core/host-layout";
import { HOST_EVENT_CSS } from "./host-event-css";
import { Checklist, DangerGroup, GuestPageGroup, SettingsGroup, SettingsSheets } from "./host-settings";
import { HeldCard, ReportedCard, ReviewCard, ReviewDeleteSheet, ReviewSheet, type PendingPhoto, type ReportedPhoto } from "./host-review";
import { UPGRADE_CSS, UPGRADE_PATH_PATTERN, UpgradeCard, UpgradeSheet } from "./checkout";

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}

export type HostEventProps = {
  event: OwnedEvent;
  stats: EventStats;
  pending: PendingPhoto[];
  held: PendingPhoto[];
  reported: ReportedPhoto[];
  invited: string[];
  hasPhotos: boolean;
  downloadSent: boolean;
  paymentConfirming: boolean;
  openUpgrade: boolean;
  challenges: { id: number; name: string }[];
};

function EventHeader({ event, stats, hasPhotos }: { event: OwnedEvent; stats: EventStats; hasPhotos: boolean }) {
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
        <span class="guest-count">{planLine(event.plan, stats.counted, guests)}</span>
        <a class="pill" href={`/e/${event.share_token}`}>
          Open event
        </a>
      </div>
    </div>
  );
}

function ShareGroup({ event, downloadSent }: { event: OwnedEvent; downloadSent: boolean }) {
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
        {hasPaidFeatures(event.plan) ? (
          <button type="button" class="secondary action" id="slideshow-open" data-sheet="slideshow-sheet">
            {raw(SLIDESHOW_ICON)}
            Slideshow
          </button>
        ) : (
          <div class="action paid-only" id="paid-features">
            {raw(SLIDESHOW_ICON)}
            <span>Slideshow and guestbook</span>
            <span class="plan-stamp">Paid plan</span>
          </div>
        )}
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

function QrSheet({ event }: { event: OwnedEvent }) {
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

function SlideshowSheet({ event }: { event: OwnedEvent }) {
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

function HostEventPage({ event, stats, pending, held, reported, invited, hasPhotos, lastPhotoAt, downloadSent, paymentConfirming, openUpgrade, challenges }: HostEventProps & { lastPhotoAt: number | null }) {
  return (
    <Layout title={event.name} head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_EVENT_CSS + WRAPPER_CSS + MESSAGES_CSS + CHALLENGE_SECTION_CSS + REVEAL_CSS + UPGRADE_CSS} bodyClass="host">
      <AppBar title={event.name} count={stats.photos} dateline={`${formatEventDate(event.event_date)} · ${daysLeft(event.expires_at).text}`} lastPhoto={lastPhotoAt === null ? null : lastPhotoLine(lastPhotoAt)} />
      <section class="event">
        {reported.length ? <ReportedCard event={event} reported={reported} /> : null}
        <EventHeader event={event} stats={stats} hasPhotos={hasPhotos} />
        <UpgradeCard event={event} confirming={paymentConfirming} />
        <Checklist event={event} hasPhotos={hasPhotos} />
        <ShareGroup event={event} downloadSent={downloadSent} />
        {pending.length ? <ReviewCard event={event} pending={pending} /> : null}
        {held.length ? <HeldCard event={event} held={held} limit={GUEST_LIMITS[event.plan] ?? 0} /> : null}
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
      <UpgradeSheet event={event} openOnLoad={openUpgrade} />
      {hasPaidFeatures(event.plan) ? <SlideshowSheet event={event} /> : null}
      {pending.length ? <ReviewSheet event={event} /> : null}
      {pending.length ? <ReviewDeleteSheet event={event} /> : null}
      <WrapperSheet eventId={event.id} wrapper={parseWrapper(event.wrapper)} />
      <MessagesSheet event={messageEvent(event)} />
      <script type="module" src={clientScriptUrl("host")} />
    </Layout>
  );
}

function messageEvent(event: OwnedEvent): MessageEvent {
  return {
    name: event.name,
    eventDate: event.event_date,
    link: `${SHARE_ORIGIN}/e/${event.share_token}`,
    justMe: event.just_me === 1,
    passwordNeeded: event.protected === 1,
    inviteOnly: event.invite_only === 1,
  };
}

export async function hostEventPage(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const latest = await env.DB.prepare("SELECT MAX(created_at) AS at FROM photos WHERE event_id = ? AND approved = 1").bind(event.id).first<{ at: number | null }>();
  const lastPhotoAt = latest?.at ?? null;
  const hasPhotos = lastPhotoAt !== null;
  const pending = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 0 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
  const held = (await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND held = 1 ORDER BY created_at, rowid").bind(event.id).all<PendingPhoto>()).results;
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
  const query = new URL(request.url).searchParams;
  const downloadSent = query.get("download") === "sent";
  const paymentConfirming = query.get("checkout") === "done";
  const openUpgrade = UPGRADE_PATH_PATTERN.test(new URL(request.url).pathname);
  const challenges = await hostChallenges(env, event.id);
  return renderPage(
    <HostEventPage event={event} stats={stats} pending={pending} held={held} reported={reported} invited={invited} hasPhotos={hasPhotos} lastPhotoAt={lastPhotoAt} downloadSent={downloadSent} paymentConfirming={paymentConfirming} openUpgrade={openUpgrade} challenges={challenges} />,
  );
}
