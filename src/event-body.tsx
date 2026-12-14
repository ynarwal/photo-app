import { raw } from "hono/html";
import { CAMERA_PLUS_ICON, CHECK_ICON, CLOCK_ICON, CLOSE_ICON, DOWNLOAD_ICON, FILTER_ICON, PLUS_ICON } from "./icons";
import { HEART, STAR, Viewer } from "./event-viewer";
import { NameForm, SORT_LABELS, Sheets, type Sort } from "./event-sheets";
import { clientScriptUrl } from "./client-scripts";
import { SHARE_ORIGIN, trusted, formatCount, photoCount, qrSvg } from "./html";
import { guestHead } from "./wrapper";
import type { Child } from "hono/jsx";
import { Layout } from "./layout";
import { Toast } from "./toast";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX } from "./access";
import { daysLeft, type EventRow } from "./expiry";
import { Guestbook, GuestbookTab } from "./guestbook-view";
import { CHALLENGE_STRIP_CSS, ChallengeStrip, type Challenge } from "./challenges";
import { downloadName } from "./photos";
import { REVEAL_CSS, RevealBand, type Reveal } from "./reveal";
import { PAGE_SIZE, type PhotoRow } from "./event-grid";

export const SELECTION_MAX = 50;
export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

export type AlbumRow = { id: number; name: string };

const ICON_SPRITE =
  '<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false">' +
  '<symbol id="icon-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4 7.3 4c2 0 3.7 1.1 4.7 2.8C13 5.1 14.7 4 16.7 4 20.3 4 22.2 7.6 21 10.8 19 15.6 12 20 12 20z"/></symbol>' +
  '<symbol id="icon-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></symbol>' +
  "</svg>";

function likeLabel(name: string, count: number): string {
  return `Like photo by ${name}, ${formatCount(count)} ${count === 1 ? "like" : "likes"}`;
}

function LikeButton({ liked, count, name }: { liked: boolean; count: number; name: string }) {
  return (
    <button type="button" class="like" aria-pressed={String(liked)} aria-label={likeLabel(name, count)}>
      {raw(HEART)}
      <span class="n">{formatCount(count)}</span>
    </button>
  );
}

function StarButton({ starred }: { starred: boolean }) {
  return (
    <button type="button" class="star" aria-pressed={String(starred)} aria-label="Highlight">
      {raw(STAR)}
    </button>
  );
}

function PendingLabel() {
  return <small class="pending" role="img" aria-label="Waiting for the host">{raw(CLOCK_ICON)}</small>;
}

function CheckBadge() {
  return (
    <span class="check" aria-hidden="true">
      {raw(CHECK_ICON)}
    </span>
  );
}

const SKIP_TO_PHOTOS = trusted(
  "var t=document.querySelector('#grid button.open');if(t){event.preventDefault();t.focus();}",
);

const EAGER_TILES = 12;
const HIGH_PRIORITY_TILES = 6;

export function Tile({ event, photo, isHost, index, hasCover }: { event: EventRow; photo: PhotoRow; isHost: boolean; index: number; hasCover: boolean }) {
  const loading = index < EAGER_TILES ? "eager" : "lazy";
  const fetchPriority = index < HIGH_PRIORITY_TILES ? (hasCover ? "auto" : "high") : undefined;
  return (
    <figure data-album={photo.album_id ?? ""} data-pending={photo.pending === 1 ? "1" : undefined} data-mine={photo.mine === 1 ? "1" : undefined} data-starred={photo.starred === 1 ? "1" : undefined} data-comments={photo.comments}>
      <button type="button" class="open" data-id={photo.id} data-name={photo.guest_name} data-at={photo.created_at} data-taken={photo.taken_at ?? undefined} data-save-name={photo.content_type ? downloadName(event.name, photo.id, photo.content_type) : undefined} data-w={photo.width ?? undefined} data-h={photo.height ?? undefined}>
        <img src={`/e/${event.share_token}/photos/${photo.id}/thumb`} class="thumb" loading={loading} fetchpriority={fetchPriority} decoding="async" alt={`Photo by ${photo.guest_name}`} />
        <CheckBadge />
      </button>
      {photo.pending === 1 ? <PendingLabel /> : null}
      <LikeButton liked={photo.liked === 1} count={photo.likes} name={photo.guest_name} />
      {isHost ? <StarButton starred={photo.starred === 1} /> : null}
    </figure>
  );
}

function counterDigits(n: number): string {
  return String(n).padStart(3, "0");
}

export type PageProps = {
  event: EventRow;
  name: string;
  isHost: boolean;
  isPreview: boolean;
  sort: Sort;
  by: string;
  mine: boolean;
  photos: PhotoRow[];
  albums: AlbumRow[];
  challenges: Challenge[];
  uploaders: { name: string; count: number }[];
  eventDate: string;
  welcome: { note: string | null; signature: string | null; cover: string | null };
  faces: { enabled: boolean; opted: boolean };
  viewOnly: boolean;
  guestbook: boolean;
  guestbookCount: number;
  shareable: boolean;
  reveal: { reveal: Reveal; othersCount: number } | null;
  hasPendingOthers: boolean;
  download: { n: number; bytes: number };
  total: number;
  ownCount: number;
  hasHighlights: boolean;
  cursor: string;
};

function PreviewBar({ event }: { event: EventRow }) {
  return (
    <nav id="admin-bar" aria-label="Guest preview">
      <a href={`/host/events/${event.id}`}>← Back to event</a>
      <span>Guest preview</span>
    </nav>
  );
}

function AdminBar({ event }: { event: EventRow }) {
  return (
    <nav id="admin-bar" aria-label="Host">
      <a href="/host">← Back to dashboard</a>
      <span>Viewing as guest</span>
      <a href={`/host/events/${event.id}`}>Event settings</a>
    </nav>
  );
}

const LONG_NAME_LENGTH = 60;

function Band({ event, eventDate, count, ownCount, isHost, name, hasPhotos }: { event: EventRow; eventDate: string; count: number; ownCount: number; isHost: boolean; name: string; hasPhotos: boolean }) {
  const left = daysLeft(event.expires_at);
  return (
    <header id="top">
      <h1 class={event.name.length > LONG_NAME_LENGTH ? "long" : undefined}>{event.name}</h1>
      <span id="counter" role="img" aria-label={photoCount(count)}>
        {counterDigits(count)}
      </span>
      <p id="dateline">
        {eventDate}
        {left.soon ? (
          <>
            {" · "}
            <button type="button" id="days-left" class="soon" aria-haspopup="dialog">
              {left.text}
            </button>
          </>
        ) : isHost ? (
          <>
            {" · "}
            <span id="days-left">{left.text}</span>
          </>
        ) : null}
      </p>
      <div class="actions">
        <button type="button" id="me" aria-haspopup="dialog" aria-label={name ? meLabel(name, ownCount) : undefined}>
          <span class="action-icon" id="me-initial" aria-hidden="true">{name ? initial(name) : raw(PLUS_ICON)}</span>
          <span class="action-label" id="me-name">{name || "Add name"}</span>
          <span id="me-count" hidden={!name || ownCount === 0}>{ownCount}</span>
        </button>
        <a id="download-all" class="needs-photos" hidden={!hasPhotos} href={`/e/${event.share_token}/photos.zip`} download>
          <span class="action-icon">{raw(DOWNLOAD_ICON)}</span>
          <span class="action-label">Download all</span>
        </a>
      </div>
    </header>
  );
}

function meLabel(name: string, ownCount: number): string {
  const added = ownCount === 0 ? "" : `, ${ownCount} ${ownCount === 1 ? "photo" : "photos"} added`;
  return `Change your name, now ${name}${added}`;
}

function initial(name: string): string {
  const first = new Intl.Segmenter().segment(name)[Symbol.iterator]().next().value;
  return (first?.segment ?? "").toUpperCase();
}

const LONG_NOTE_CHARS = 140;

// Static code; the token and note arrive as data attributes, so the script's hash never changes.
const DISMISSED_SCRIPT = trusted(
  `const s = document.currentScript; const seen = (localStorage.getItem("welcome-dismissed-" + s.dataset.token) || "").replace(/\\r\\n?/g, "\\n"); if (seen === s.dataset.note) document.documentElement.classList.add("welcome-dismissed");`,
);

function WelcomeNote({ event, note, signature, filtered }: { event: EventRow; note: string; signature: string | null; filtered: boolean }) {
  const lines = note.split(/\r?\n/);
  const isLong = [...note].length > LONG_NOTE_CHARS || lines.length > 4;
  return (
    <>
      <article class={["welcome", isLong ? "long" : "", filtered ? "filtered" : ""].filter(Boolean).join(" ")} id="welcome" aria-labelledby="welcome-from">
        <h2 id="welcome-from">{signature ? `From ${signature}` : "From the hosts"}</h2>
        <p>
          {lines.map((line, i) => (
            <>
              {i > 0 ? <br /> : null}
              {line}
            </>
          ))}
        </p>
        <button type="button" id="welcome-dismiss">
          Got it
        </button>
      </article>
      <script data-token={event.share_token} data-note={note} dangerouslySetInnerHTML={{ __html: DISMISSED_SCRIPT }} />
    </>
  );
}

function Toolbar({ p, hasPhotos }: { p: PageProps; hasPhotos: boolean }) {
  const hasHighlights = p.hasHighlights;
  const showFilter = hasPhotos || p.isHost;
  return (
    <>
      <div id="toolbar">
        <nav id="tabs" aria-label="Photos" hidden={!hasPhotos && p.albums.length === 0 && !p.guestbook}>
          <button type="button" class="tab" data-album="" aria-pressed="true">
            All photos
          </button>
          {p.viewOnly ? null : (
            <button type="button" class="tab needs-photos" data-album="mine" aria-pressed="false" hidden={!hasPhotos}>
              Mine
            </button>
          )}
          {hasHighlights ? (
            <button type="button" class="tab" data-album="starred" aria-pressed="false">
              Highlights
            </button>
          ) : null}
          {p.albums.map((a) => (
            <button type="button" class="tab" data-album={a.id} aria-pressed="false">
              {a.name}
            </button>
          ))}
          {p.guestbook ? <GuestbookTab count={p.guestbookCount} /> : null}
        </nav>
        <button type="button" id="filter-btn" aria-haspopup="dialog" aria-label="Filter and sort" hidden={!showFilter}>
          {raw(FILTER_ICON)}
        </button>
        <button type="button" id="select-toggle" class="needs-photos" hidden={!hasPhotos}>
          Select
        </button>
      </div>
      <Chips sort={p.sort} by={p.by} />
    </>
  );
}

export function Chips({ sort, by }: { sort: Sort; by: string }) {
  return (
    <div id="chips">
      {"\n"}
      {sort === "newest" ? null : (
        <button type="button" class="chip" data-clear="sort" aria-label={`Remove sort: ${SORT_LABELS[sort]}`}>
          {SORT_LABELS[sort]} ×
        </button>
      )}
      {by === "" ? null : (
        <button type="button" class="chip" data-clear="by" aria-label={`Remove filter: photos by ${by}`}>
          By {by} ×
        </button>
      )}
    </div>
  );
}

const PRE_ALBUM_SCRIPT = trusted(`{
  const m = /^#album-(starred|[0-9]+)$/.exec(location.hash);
  if (m) {
    const style = document.createElement("style");
    style.id = "pre-album";
    style.textContent = m[1] === "starred"
      ? "#grid figure:not([data-starred]) { display: none; } #highlights-note { display: block; }"
      : '#grid figure:not([data-album="' + m[1] + '"]) { display: none; }';
    document.head.append(style);
  }
}`);

function HostShareActions({ link, name }: { link: string; name: string }) {
  return (
    <div id="host-share" style="display:flex;gap:12px;justify-content:center;margin-top:16px">
      <button type="button" id="host-share-link" class="secondary" data-link={link} data-name={name}>
        Share link
      </button>
      <button type="button" id="host-show-qr" class="secondary">
        Show QR code
      </button>
    </div>
  );
}

function HostQrSheet({ link }: { link: string }) {
  return (
    <dialog id="host-qr-sheet" class="sheet" aria-label="QR code">
      <h2>QR code</h2>
      <div style="background:#fff;padding:16px;border-radius:16px;max-width:280px;margin:8px auto;line-height:0">{raw(qrSvg(link))}</div>
    </dialog>
  );
}

// Everything in the head depends on the event alone, so it can be sent before the photo query returns.
export function EventShell({ event, children }: { event: EventRow; children?: Child }) {
  return (
    <Layout title={event.name} bodyClass="event" css={REVEAL_CSS} head={<>{raw(guestHead(event))}<style>{raw("@view-transition { navigation: auto; }")}</style><style>{raw(CHALLENGE_STRIP_CSS)}</style></>}>
      {children}
    </Layout>
  );
}

export function EventDocument({ p }: { p: PageProps }) {
  return (
    <EventShell event={p.event}>
      <EventBody p={p} />
    </EventShell>
  );
}

export function EventBody({ p }: { p: PageProps }) {
  const { event, isHost, photos } = p;
  const hasPhotos = photos.length > 0 || p.mine || p.by !== "";
  const hasHiddenPhotos = p.reveal !== null && p.reveal.othersCount > 0;
  const isWaiting = !isHost && !p.viewOnly && (hasHiddenPhotos || p.hasPendingOthers);
  return (
    <>
      {raw(ICON_SPRITE)}
      <a id="skip-link" href="#grid" onclick={SKIP_TO_PHOTOS}>Skip to photos</a>
      {isHost ? <AdminBar event={event} /> : null}
      {p.isPreview ? <PreviewBar event={event} /> : null}
      <Band event={event} eventDate={p.eventDate} count={p.total} ownCount={p.ownCount} isHost={isHost} name={p.name} hasPhotos={hasPhotos} />
      {p.welcome.cover ? <img class="event-cover" src={`/e/${event.share_token}/photos/${p.welcome.cover}/display`} alt="" fetchpriority="high" /> : null}
      {p.viewOnly || p.challenges.length === 0 ? null : <ChallengeStrip challenges={p.challenges} />}
      {p.reveal ? <RevealBand reveal={p.reveal.reveal} isHost={isHost} viewOnly={p.viewOnly} othersCount={p.reveal.othersCount} /> : null}
      <Toolbar p={p} hasPhotos={hasPhotos} />
      <p id="highlights-note" class="hint" hidden>
        Highlights are photos picked by the host.
      </p>
      <button type="button" id="new-photos" class="secondary" hidden></button>
      <script dangerouslySetInnerHTML={{ __html: PRE_ALBUM_SCRIPT }} />
      <div id="roll">
        {p.welcome.note ? <WelcomeNote event={event} note={p.welcome.note} signature={p.welcome.signature} filtered={p.mine || p.by !== ""} /> : null}
        <div id="grid">
          {photos.map((photo, index) => (
            <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={p.welcome.cover !== null} />
          ))}
        </div>
        <div id="grid-end" data-total={p.total} data-highlights={p.hasHighlights ? "1" : "0"} data-cursor={p.cursor}></div>
      </div>
      <p id="empty-mine" hidden={!p.mine || photos.length > 0}>
        Photos you add show up here
      </p>
      {isWaiting ? (
        <p id="empty" class="to-shutter" hidden={photos.length > 0 || p.mine}>
          Add your first photo
        </p>
      ) : (
        <div id="empty" hidden={photos.length > 0 || p.mine}>
          <h2>No photos yet</h2>
          <p>{p.viewOnly ? "Photos will appear here." : "Tap the yellow button to add the first one."}</p>
          {isHost ? <HostShareActions link={`${SHARE_ORIGIN}/e/${event.share_token}`} name={event.name} /> : null}
        </div>
      )}
      {isHost ? <HostQrSheet link={`${SHARE_ORIGIN}/e/${event.share_token}`} /> : null}
      {p.guestbook ? <Guestbook token={event.share_token} isHost={isHost} /> : null}
      <form id="digest" class="card" hidden>
        <label for="digest-email">Email me when new photos are added</label>
        <div class="row">
          <input type="email" id="digest-email" autocapitalize="off" required autocomplete="email" maxlength={254} />
          <button type="submit">Notify me</button>
        </div>
        <p id="digest-status" role="status"></p>
      </form>
      <Viewer isHost={isHost} />
      <div id="selectbar" hidden>
        <span id="selected-count">0 selected</span>
        <button type="button" id="select-cancel" class="secondary icon" aria-label="Cancel selection">
          {raw(CLOSE_ICON)}
        </button>
        <button type="button" id="select-all" class="secondary">
          Select all
        </button>
        <button type="button" id="selected-share" class="secondary" hidden>
          Share
        </button>
        <button type="button" id="selected-download" aria-label="Download" disabled>
          Download
        </button>
        <button type="button" id="selected-delete" class="secondary" hidden>
          Delete
        </button>
      </div>
      <dialog id="bulk-delete-sheet" class="sheet" aria-labelledby="bulk-delete-title">
        <button type="button" id="bulk-delete-x" class="sheet-x" aria-label="Close">
          ×
        </button>
        <p id="bulk-delete-title"></p>
        <button type="button" id="bulk-delete-confirm" class="danger">
          Delete
        </button>
        <button type="button" id="bulk-delete-cancel" class="secondary">
          Cancel
        </button>
      </dialog>
      <Sheets p={p} hasPhotos={hasPhotos} />
      <div id="flash" aria-hidden="true"></div>
      <Toast />
      <div id="bar">
        <div id="progress">
          <p id="status" hidden></p>
          <p id="upload-announce" role="status"></p>
        </div>
        <p id="shutter-hint" role="status"></p>
        <input type="file" id="pick" accept="image/*" multiple hidden data-token={event.share_token} data-max-bytes={PHOTO_MAX_BYTES} data-heic-url={clientScriptUrl("heic")} data-prepare-worker-url={clientScriptUrl("prepare-worker")} />
        <button type="button" id="add" aria-label="Add photos" hidden={p.viewOnly || p.isPreview}>
          {raw(CAMERA_PLUS_ICON)}
        </button>
      </div>
      <div id="page-config" hidden data-config={JSON.stringify(pageConfig(p))}></div>
      <template id="name-form-template">
        <NameForm event={event} value="" error="" button="Save name" />
      </template>
      <script type="module" src={clientScriptUrl("guest")} />
      <script type="module" src={clientScriptUrl("viewer")} />
      <script type="module" src={clientScriptUrl("upload")} />
    </>
  );
}

function pageConfig(p: PageProps) {
  return {
    token: p.event.share_token,
    isHost: p.isHost,
    guest: p.name,
    ownCount: p.ownCount,
    sort: p.sort,
    by: p.by,
    mine: p.mine,
    welcomeNote: p.welcome.note ?? "",
    canHintShutter: !p.isHost && !p.viewOnly,
    pageSize: PAGE_SIZE,
    selectionMax: SELECTION_MAX,
    nameMax: GUEST_NAME_MAX,
    guestCookie: GUEST_COOKIE,
    guestCookieTtlS: GUEST_COOKIE_TTL_S,
  };
}
