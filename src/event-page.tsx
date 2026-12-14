import { raw } from "hono/html";
import { CAMERA_PLUS_ICON, CHECK_ICON, CLOCK_ICON, CLOSE_ICON, DOWNLOAD_ICON, FILTER_ICON, PLUS_ICON } from "./icons";
import { HEART, STAR, Viewer } from "./event-viewer";
import { NameForm, SORT_LABELS, SORTS, Sheets, type Sort } from "./event-sheets";
import { sessionEmail } from "./auth";
import { clientScriptUrl } from "./client-scripts";
import { SHARE_ORIGIN, trusted, badRequest, formatCount, formatEventDate, manifestResponse, notFound, photoCount, qrSvg } from "./html";
import { joinScreen, loadJoinDetails } from "./join";
import { guestHead, parseWrapper, themeColor } from "./wrapper";
import type { Child } from "hono/jsx";
import { Layout, renderPage, streamPage } from "./layout";
import { Toast } from "./toast";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, actingName, findEvent, guestId, guestIdSetCookie } from "./access";
import { daysLeft, type EventRow } from "./expiry";
import { Guestbook, GuestbookTab } from "./guestbook-view";
import { CHALLENGE_STRIP_CSS, ChallengeStrip, challengesStatement, type Challenge } from "./challenges";
import { downloadName } from "./photos";
import { UNKNOWN_PHOTO_BYTES } from "./zip";
import { REVEAL_CSS, RevealBand, isRevealed, parseReveal, type Reveal } from "./reveal";

export const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
export const UPLOAD_FAILED_PATH_PATTERN = /^\/e\/([^/]+)\/upload-failed$/;
export const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
export const EVENT_PATH_PATTERN = /^\/e\/([^/]+)(\/name|\/photos)?$/;
export const SELECTION_MAX = 50;
export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

// Components become a string only where authPage or the inline script needs markup.
function markup(node: unknown): string {
  return String(node);
}

async function namePrompt(request: Request, env: Env, event: EventRow, value = "", error = "", status = 200): Promise<Response> {
  const details = await loadJoinDetails(env, event, guestId(request, event.share_token) ?? "");
  const form = markup(<NameForm event={event} value={value} error={error} button="Join" autofocus showPrivacy />);
  return joinScreen({ title: event.name, head: guestHead(event) }, "Your name shows next to the photos you add.", form, details, status);
}

export type PhotoRow = { pending: number; id: string; seq?: number; guest_name: string; created_at: number; taken_at?: number | null; content_type?: string; album_id: number | null; likes: number; comments: number; liked: number; mine: number; starred: number; width?: number | null; height?: number | null };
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

function Tile({ event, photo, isHost, index, hasCover }: { event: EventRow; photo: PhotoRow; isHost: boolean; index: number; hasCover: boolean }) {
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

const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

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

export const PAGE_SIZE = 120;
export const PAGE_SIZE_MAX = 600;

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

function Chips({ sort, by }: { sort: Sort; by: string }) {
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
function EventShell({ event, children }: { event: EventRow; children?: Child }) {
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

function EventBody({ p }: { p: PageProps }) {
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

type PageRow = PhotoRow;
type PageMeta = { total: number; highlights: number };

const IS_OWN = "(guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
const VISIBLE_PHOTOS = `FROM photos WHERE event_id = ?3 AND ((approved = 1 AND ?4 = 1) OR ${IS_OWN}) AND (?5 = '' OR guest_name = ?5) AND (?6 = 0 OR ${IS_OWN})`;

// The tab whose photos the grid holds: an album's id, Highlights, or null for every photo.
export type Tab = number | "starred" | null;

const IN_TAB = "(?7 IS NULL OR album_id = ?7) AND (?8 = 0 OR starred_at IS NOT NULL)";

function tabBinds(tab: Tab): [number | null, number] {
  return [typeof tab === "number" ? tab : null, tab === "starred" ? 1 : 0];
}

// The total and highlights flag for a view, without touching likes or comments. Highlights ignore the tab, so its tab stays.
function metaStatement(env: Env, event: EventRow, gid: string, everyone: boolean, by: string, mine: boolean, tab: Tab): D1PreparedStatement {
  return env.DB.prepare(`SELECT COALESCE(SUM(${IN_TAB}), 0) AS total, COALESCE(MAX(starred_at IS NOT NULL), 0) AS highlights ${VISIBLE_PHOTOS}`)
    .bind("", gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, ...tabBinds(tab));
}

// The sort key of the last photo a guest was shown; the next page starts after it.
export type Cursor = { createdAt: number; seq: number; likes: number };

const LIKE_COUNT = "(SELECT COUNT(*) FROM likes WHERE photo_id = photos.id)";

const AFTER_CURSOR: Record<Sort, string> = {
  newest: "(created_at < ?9 OR (created_at = ?9 AND rowid < ?10))",
  oldest: "(created_at > ?9 OR (created_at = ?9 AND rowid > ?10))",
  liked: `(${LIKE_COUNT} < ?11 OR (${LIKE_COUNT} = ?11 AND (created_at < ?9 OR (created_at = ?9 AND rowid < ?10))))`,
};

export function parseTab(params: URLSearchParams): Tab {
  if (params.get("starred") === "1") return "starred";
  const album = params.get("album");
  const isId = album !== null && /^[0-9]{1,15}$/.test(album);
  return isId ? Number(album) : null;
}

export function parseCursor(value: string | null): Cursor | null {
  const parts = (value ?? "").split(",").map(Number);
  const isValid = parts.length === 3 && parts.every((n) => Number.isSafeInteger(n));
  if (!isValid) return null;
  return { createdAt: parts[0]!, seq: parts[1]!, likes: parts[2]! };
}

function cursorBinds(sort: Sort, after: Cursor | null): number[] {
  if (!after) return [];
  return sort === "liked" ? [after.createdAt, after.seq, after.likes] : [after.createdAt, after.seq];
}

function parseLimit(value: string | null): number {
  const n = Number(value);
  const isValid = Number.isInteger(n) && n >= 1;
  return isValid ? Math.min(n, PAGE_SIZE_MAX) : PAGE_SIZE;
}

function nextCursor(sort: Sort, rows: PageRow[], limit: number): string {
  const last = rows[rows.length - 1];
  if (!last || rows.length < limit) return "";
  return [last.created_at, last.seq ?? 0, sort === "liked" ? last.likes : 0].join(",");
}

// Everything a Tile shows; ?1 is the guest's name and ?2 their guest id.
const PHOTO_COLUMNS = `id, rowid AS seq, guest_name, created_at, album_id, starred_at IS NOT NULL AS starred,
      ${LIKE_COUNT} AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) AS comments,
      EXISTS (SELECT 1 FROM likes WHERE photo_id = photos.id AND guest_name = ?1) AS liked,
      COALESCE(${IS_OWN}, 0) AS mine, approved = 0 AS pending, width, height, taken_at, content_type`;

export function photosStatement(env: Env, event: EventRow, name: string, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit = PAGE_SIZE): D1PreparedStatement {
  const afterCursor = after ? `AND ${AFTER_CURSOR[sort]}` : "";
  return env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS}
    ${VISIBLE_PHOTOS} AND ${IN_TAB} ${afterCursor} ORDER BY ${SORT_ORDER[sort]} LIMIT ${limit}`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, ...tabBinds(tab), ...cursorBinds(sort, after));
}

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
async function gridFragment(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, tab: Tab, after: Cursor | null, limit: number): Promise<Response> {
  const [result, metaResult] = await env.DB.batch([
    photosStatement(env, event, name, gid, everyone, sort, by, mine, tab, after, limit),
    metaStatement(env, event, gid, everyone, by, mine, tab),
  ]);
  const photos = result!.results as PageRow[];
  const meta = metaResult!.results[0] as PageMeta;
  return renderPage(
    <>
      <Chips sort={sort} by={by} />
      <div id="grid">
        {photos.map((photo, index) => (
          <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={false} />
        ))}
      </div>
      <div id="grid-end" data-total={meta.total} data-highlights={meta.highlights === 1 ? "1" : "0"} data-cursor={nextCursor(sort, photos, limit)}></div>
    </>,
  );
}

function parseIds(value: string): string[] {
  return value.split(",").filter((id) => id !== "").slice(0, PAGE_SIZE_MAX);
}

// The tiles for photos that just arrived in the browser, so they are built by Tile like every other tile.
async function arrivedTiles(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, ids: string[]): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT ${PHOTO_COLUMNS} ${VISIBLE_PHOTOS} AND id IN (SELECT value FROM json_each(?7)) ORDER BY created_at DESC, rowid DESC`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, "", 0, JSON.stringify(ids))
    .all<PageRow>();
  return renderPage(
    <div id="grid">
      {result.results.map((photo, index) => (
        <Tile event={event} photo={photo} isHost={isHost} index={index} hasCover={false} />
      ))}
    </div>,
  );
}

function eventPage(event: EventRow, name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
  const body = eventBody(event, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
  return streamPage((children) => <EventShell event={event}>{children}</EventShell>, body);
}

async function eventBody(event: EventRow, name: string, isHost: boolean, isPreview: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort, by: string, mine: boolean): Promise<Child> {
  const revealed = isRevealed(reveal);
  const everyone = isHost || revealed;
  const [, faces, uploaders, photos, photoMeta, albums, welcome, challenges, others, pending, zipSize, own] = await env.DB.batch([
    // Records that a guest opened the page in the same round trip; hosts and previews don't count.
    env.DB.prepare("INSERT OR IGNORE INTO guest_opens (event_id, guest_id, opened_at) SELECT ?1, ?2, ?3 WHERE ?4 = 0").bind(event.id, gid, Date.now(), isHost || isPreview ? 1 : 0),
    env.DB.prepare(
      "SELECT faces_enabled AS enabled, EXISTS (SELECT 1 FROM face_optins WHERE event_id = events.id AND guest_id = ?) AS opted FROM events WHERE id = ?",
    ).bind(gid, event.id),
    env.DB.prepare(
      "SELECT guest_name, COUNT(*) AS n FROM photos WHERE event_id = ?1 AND ((approved = 1 AND ?2 = 1) OR guest_id = ?3 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?3)) GROUP BY guest_name ORDER BY guest_name",
    ).bind(event.id, everyone ? 1 : 0, gid),
    photosStatement(env, event, name, gid, everyone, sort, by, mine, null, null),
    metaStatement(env, event, gid, everyone, by, mine, null),
    env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id),
    env.DB.prepare(
      "SELECT welcome_note AS note, welcome_signature AS signature, just_me, invite_only = 0 AND password_hash IS NULL AS shareable, (SELECT COUNT(*) FROM guestbook WHERE event_id = events.id) AS notes, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND (?1 = 1 OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))) AS cover FROM events WHERE id = ?3",
    ).bind(everyone ? 1 : 0, gid, event.id),
    challengesStatement(env, event.id, gid, everyone),
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)").bind(event.id, gid),
    env.DB.prepare("SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND approved = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)) AS pending").bind(event.id, gid),
    env.DB.prepare(
      "SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(original_bytes, ?4)), 0) AS bytes FROM photos WHERE event_id = ?1 AND approved = 1 AND (?2 = 1 OR guest_id = ?3 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?3))",
    ).bind(event.id, everyone ? 1 : 0, gid, UNKNOWN_PHOTO_BYTES),
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?1 AND (guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))").bind(event.id, gid),
  ]);
  if (!faces || !uploaders || !photos || !photoMeta || !albums || !welcome || !challenges || !others || !pending) {
    throw new Error("D1 batch returned fewer results than statements");
  }
  const pageRows = photos.results as PageRow[];
  const pageMeta = photoMeta.results[0] as PageMeta;
  const facesRow = faces.results[0] as { enabled: number; opted: number } | undefined;
  const welcomeRow = welcome.results[0] as { note: string | null; signature: string | null; cover: string | null; just_me: number; shareable: number; notes: number } | undefined;
  const othersCount = (others.results[0] as { n: number }).n;
  const hasPendingOthers = (pending.results[0] as { pending: number }).pending === 1;
  const props: PageProps = {
    event,
    name,
    isHost,
    isPreview,
    sort,
    by,
    mine,
    photos: pageRows,
    total: pageMeta.total,
    ownCount: (own!.results[0] as { n: number }).n,
    hasHighlights: pageMeta.highlights === 1,
    cursor: nextCursor(sort, pageRows, PAGE_SIZE),
    albums: albums.results as AlbumRow[],
    challenges: challenges.results as Challenge[],
    uploaders: (uploaders.results as { guest_name: string; n: number }[]).map((u) => ({ name: u.guest_name, count: u.n })),
    eventDate: formatEventDate(event.event_date),
    welcome: { note: welcomeRow?.note ?? null, signature: welcomeRow?.signature ?? null, cover: welcomeRow?.cover ?? null },
    faces: { enabled: facesRow?.enabled === 1, opted: facesRow?.opted === 1 },
    viewOnly: welcomeRow?.just_me === 1 && !isHost,
    guestbook: welcomeRow?.just_me !== 1,
    guestbookCount: welcomeRow?.notes ?? 0,
    shareable: welcomeRow?.shareable === 1 && welcomeRow.just_me !== 1,
    reveal: revealed ? null : { reveal, othersCount },
    hasPendingOthers,
    download: zipSize!.results[0] as { n: number; bytes: number },
  };
  return <EventBody p={props} />;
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

export async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const start = Date.now();
  const response = await guestEventResponse(request, env, token, isNameSubmit);
  response.headers.set("server-timing", `db;dur=${Date.now() - start}`);
  return response;
}

async function guestEventResponse(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = (await actingName(request, env, event)) ?? "";
    const params = new URL(request.url).searchParams;
    const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
    const by = params.get("by") ?? "";
    const existing = guestId(request, token);
    const gid = existing ?? crypto.randomUUID();
    const isEventHost = (await sessionEmail(request, env)) === event.host_email;
    const isPreview = isEventHost && params.get("preview") === "1";
    const isHost = isEventHost && !isPreview;
    const mine = params.get("mine") === "1";
    const after = parseCursor(params.get("after"));
    const reveal = parseReveal(event);
    const ids = params.get("ids");
    if (params.get("fragment") === "1" && ids !== null) return arrivedTiles(event, name, isHost, env, gid, isHost || isRevealed(reveal), parseIds(ids));
    if (params.get("fragment") === "1") return gridFragment(event, name, isHost, env, gid, isHost || isRevealed(reveal), sort, by, mine, parseTab(params), after, parseLimit(params.get("limit")));
    const page = await eventPage(event, name, isHost, isPreview, env, gid, reveal, sort, by, mine);
    if (!existing && !isPreview) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
    return page;
  }
  const name = String((await request.formData()).get("name") ?? "").trim();
  if (!name) return namePrompt(request, env, event, "", "Please enter your name.", 400);
  if (name.length > GUEST_NAME_MAX) {
    return namePrompt(request, env, event, name, `Your name must be ${GUEST_NAME_MAX} characters or fewer.`, 400);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `/e/${event.share_token}`,
      "set-cookie": `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`,
    },
  });
}

export async function eventManifest(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path, themeColor(parseWrapper(event.wrapper)));
}

export async function reportUploadFailure(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  await env.DB.prepare("INSERT INTO upload_failures (event_id, created_at) VALUES (?, ?)").bind(event.id, Date.now()).run();
  return new Response(null, { status: 204 });
}

export async function setGuestFaces(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(event.id).first();
  if (!enabled) return notFound();
  const gid = guestId(request, token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(event.id, gid, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(event.id, gid);
  await statement.run();
  return new Response(null, { status: 204 });
}
