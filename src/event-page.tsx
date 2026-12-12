import { raw } from "hono/html";
import { commentInitials, commentTime, keyboardOffset, photoTime } from "./comment-format";
import { sessionEmail } from "./auth";
import { clientScriptUrl } from "./client-scripts";
import { SHARE_ORIGIN, badRequest, formatEventDate, manifestResponse, notFound, photoCount, qrSvg } from "./html";
import { joinScreen, loadJoinDetails } from "./join";
import { guestHead, parseWrapper, themeColor } from "./wrapper";
import { Layout, renderPage } from "./layout";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, actingName, findEvent, guestId, guestIdSetCookie } from "./access";
import { daysLeft, expirySheet, type EventRow } from "./expiry";
import { Guestbook, GuestbookTab } from "./guestbook-view";
import { CHALLENGE_STRIP_CSS, CHALLENGE_STRIP_SCRIPT, ChallengeStrip, challengesStatement, type Challenge } from "./challenges";
import { REVEAL_CSS, RevealBand, isRevealed, parseReveal, type Reveal } from "./reveal";

export const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
export const UPLOAD_FAILED_PATH_PATTERN = /^\/e\/([^/]+)\/upload-failed$/;
export const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
export const EVENT_PATH_PATTERN =/^\/e\/([^/]+)(\/name|\/photos)?$/;
export const SELECTION_MAX = 50;
export const COMMENT_MAX = 500;
const COMMENT_COUNT_FROM = COMMENT_MAX - 50;
export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

// Components become a string only where authPage or the inline script needs markup.
function markup(node: unknown): string {
  return String(node);
}

function NameForm({ event, value, error, button, autofocus }: { event: EventRow; value: string; error: string; button: string; autofocus?: boolean }) {
  return (
    <form method="post" action={`/e/${event.share_token}/name`}>
      {error ? <p role="alert">{error}</p> : null}
      <label>
        Your name <input type="text" name="name" value={value} maxlength={GUEST_NAME_MAX} required autocomplete="name" autocapitalize="words" enterkeyhint="done" autofocus={autofocus} />
      </label>
      <button type="submit">{button}</button>
    </form>
  );
}

async function namePrompt(request: Request, env: Env, event: EventRow, value = "", error = "", status = 200): Promise<Response> {
  const details = await loadJoinDetails(env, event, guestId(request, event.share_token) ?? "");
  const form = markup(<NameForm event={event} value={value} error={error} button="Join" autofocus />);
  return joinScreen({ title: event.name, head: guestHead(event) }, "Your name shows next to the photos you add.", form, details, status);
}

export type PhotoRow = { pending: number; id: string; guest_name: string; created_at: number; album_id: number | null; likes: number; comments: number; liked: number; mine: number; starred: number };
export type AlbumRow = { id: number; name: string };

const DELETE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const SYMBOL_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"';
// The paths live once in ICON_SPRITE; every tile and button just points at them.
const HEART = `<svg ${SYMBOL_ATTRS}><use href="#icon-heart"/></svg>`;
const STAR = `<svg ${SYMBOL_ATTRS}><use href="#icon-star"/></svg>`;
const ICON_SPRITE =
  '<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false">' +
  '<symbol id="icon-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4 7.3 4c2 0 3.7 1.1 4.7 2.8C13 5.1 14.7 4 16.7 4 20.3 4 22.2 7.6 21 10.8 19 15.6 12 20 12 20z"/></symbol>' +
  '<symbol id="icon-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></symbol>' +
  "</svg>";
const COMMENT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';
const PLUS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const CAMERA_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M12 10.5v6M9 13.5h6"/></svg>';
const FILTER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>';
const CLOCK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function likeLabel(name: string, count: number): string {
  return `Like photo by ${name}, ${count} ${count === 1 ? "like" : "likes"}`;
}

function LikeButton({ liked, count, name }: { liked: boolean; count: number; name: string }) {
  return (
    <button type="button" class="like" aria-pressed={String(liked)} aria-label={likeLabel(name, count)}>
      {raw(HEART)}
      <span class="n">{count}</span>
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

// Fade in only thumbnails that took a while to arrive; cached ones show at once.
const THUMB_LOADED =
  "var e=performance.getEntriesByName(this.currentSrc)[0];if(e&&e.duration>50)this.classList.add('fade');this.classList.add('loaded')";

function Tile({ event, photo, isHost }: { event: EventRow; photo: PhotoRow; isHost: boolean }) {
  return (
    <figure data-album={photo.album_id ?? ""} data-pending={photo.pending === 1 ? "1" : undefined} data-mine={photo.mine === 1 ? "1" : undefined} data-starred={photo.starred === 1 ? "1" : undefined} data-comments={photo.comments}>
      <button type="button" class="open" data-id={photo.id} data-name={photo.guest_name} data-at={photo.created_at}>
        <img src={`/e/${event.share_token}/photos/${photo.id}/thumb`} class="thumb" loading="lazy" decoding="async" alt={`Photo by ${photo.guest_name}`} onload={THUMB_LOADED} onerror={THUMB_LOADED} />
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

export const SORTS = ["newest", "oldest", "liked"] as const;
export type Sort = (typeof SORTS)[number];
const SORT_ORDER: Record<Sort, string> = {
  newest: "created_at DESC, rowid DESC",
  oldest: "created_at ASC, rowid ASC",
  liked: "likes DESC, created_at DESC, rowid DESC",
};

const SORT_LABELS: Record<Sort, string> = { newest: "Newest", oldest: "Oldest", liked: "Most liked" };
export type PageProps = {
  event: EventRow;
  name: string;
  isHost: boolean;
  sort: Sort;
  by: string;
  mine: boolean;
  photos: PhotoRow[];
  albums: AlbumRow[];
  challenges: Challenge[];
  uploaders: string[];
  eventDate: string;
  welcome: { note: string | null; cover: string | null };
  faces: { enabled: boolean; opted: boolean };
  viewOnly: boolean;
  guestbook: boolean;
  reveal: { reveal: Reveal; othersCount: number } | null;
  hasPendingOthers: boolean;
  total: number;
  hasHighlights: boolean;
};

export const PAGE_SIZE = 120;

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

function Band({ event, eventDate, count, isHost, name, hasPhotos }: { event: EventRow; eventDate: string; count: number; isHost: boolean; name: string; hasPhotos: boolean }) {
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
        <button type="button" id="me" aria-haspopup="dialog" aria-label={name ? `Change your name, now ${name}` : undefined}>
          <span class="action-icon" id="me-initial" aria-hidden="true">{name ? initial(name) : raw(PLUS_ICON)}</span>
          <span class="action-label" id="me-name">{name || "Add name"}</span>
        </button>
        <a id="download-all" class="needs-photos" hidden={!hasPhotos} href={`/e/${event.share_token}/photos.zip`} download>
          <span class="action-icon">{raw(DOWNLOAD_ICON)}</span>
          <span class="action-label">Download all</span>
        </a>
      </div>
    </header>
  );
}

function initial(name: string): string {
  const first = new Intl.Segmenter().segment(name)[Symbol.iterator]().next().value;
  return (first?.segment ?? "").toUpperCase();
}

const LONG_NOTE_CHARS = 140;

function WelcomeNote({ event, note, filtered }: { event: EventRow; note: string; filtered: boolean }) {
  const lines = note.split(/\r?\n/);
  const isLong = [...note].length > LONG_NOTE_CHARS || lines.length > 4;
  const dismissedScript = `if (localStorage.getItem("welcome-dismissed-${event.share_token}") === ${jsonForScript(note)}) document.documentElement.classList.add("welcome-dismissed");`;
  return (
    <>
      <article class={["welcome", isLong ? "long" : "", filtered ? "filtered" : ""].filter(Boolean).join(" ")} id="welcome" aria-labelledby="welcome-from">
        <h2 id="welcome-from">From the hosts</h2>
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
      <script dangerouslySetInnerHTML={{ __html: dismissedScript }} />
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
          {p.guestbook ? <GuestbookTab /> : null}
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

function Viewer({ isHost }: { isHost: boolean }) {
  return (
    <dialog id="viewer" aria-label="Photo">
      <div class="col">
        <button type="button" id="close" class="round" aria-label="Close">
          ×
        </button>
        <div id="stage">
          <div class="slide" id="slide-prev" hidden>
            <img id="prev-img" alt="" draggable="false" />
          </div>
          <div class="slide" id="slide-full">
            <img id="placeholder" alt="" draggable="false" />
            <img id="full" alt="" draggable="false" />
          </div>
          <div class="slide" id="slide-next" hidden>
            <img id="next-img" alt="" draggable="false" />
          </div>
        </div>
        <button type="button" id="prev" class="step" aria-label="Previous photo">
          ‹
        </button>
        <button type="button" id="next" class="step" aria-label="Next photo">
          ›
        </button>
        <div id="comments-scrim" hidden></div>
        <section id="comments-panel" role="dialog" aria-label="Comments">
          <div class="panel-head">
            <h2>
              Comments <span id="comment-count">0</span>
            </h2>
            <button type="button" id="comments-close" class="secondary" aria-label="Close comments">
              ×
            </button>
          </div>
          <div id="comments"></div>
          <form id="comment-form">
            <input type="text" id="comment-input" enterkeyhint="send" maxlength={COMMENT_MAX} placeholder="Add a comment…" aria-label="Add a comment" required />
            <span id="comment-chars" hidden></span>
            <button type="submit">Post</button>
          </form>
        </section>
        <p id="highlight-note" role="status"></p>
        <div id="viewer-bar">
          <div class="info">
            <div class="who-box">
              <span id="who"></span>
              <span id="when"></span>
              <span id="position"></span>
            </div>
            <div class="actions">
              <button type="button" id="comments-btn" class="pill" aria-label="Comments">
                {raw(COMMENT_ICON)}
                <span class="label">Comment</span>
                <span class="n" id="comments-btn-count">
                  0
                </span>
              </button>
              <button type="button" id="like-full" class="pill like" aria-pressed="false" aria-label="Like">
                {raw(HEART)}
                <span class="label" id="like-label">Likes</span>
                <span class="n">0</span>
              </button>
              {isHost ? (
                <button type="button" id="star-full" class="pill star" aria-pressed="false" aria-label="Highlight">
                  {raw(STAR)}
                </button>
              ) : null}
              <button type="button" id="delete" class="pill" aria-label="Delete photo" hidden={!isHost}>
                {raw(DELETE_ICON)}
                <span class="label">Delete</span>
              </button>
              <a id="download" class="pill" href="#" download aria-label="Download">
                {raw(DOWNLOAD_ICON)}
                <span class="label">Download</span>
              </a>
            </div>
          </div>
        </div>
      </div>
      <dialog id="delete-sheet" aria-labelledby="delete-title">
        <button type="button" id="delete-x" class="sheet-x" aria-label="Close">
          ×
        </button>
        <p id="delete-title"></p>
        <button type="button" id="delete-confirm" class="danger">
          Delete
        </button>
        <button type="button" id="delete-cancel" class="secondary">
          Cancel
        </button>
      </dialog>
    </dialog>
  );
}

function Choice({ name, value, checked, label }: { name: string; value: string; checked?: boolean; label: string }) {
  return (
    <label class="choice">
      <input type="radio" name={name} value={value} checked={checked} /> {label}
    </label>
  );
}

function Sheets({ p, hasPhotos }: { p: PageProps; hasPhotos: boolean }) {
  const { event, name, isHost, albums } = p;
  const showUploaders = hasPhotos && p.uploaders.length > 0;
  return (
    <>
      <dialog id="me-sheet" class="sheet" aria-labelledby="me-title">
        <div class="sheet-header">
          <h2 id="me-title">Your name</h2>
          <button type="button" id="me-close" class="text">
            Cancel
          </button>
        </div>
        <p class="hint">Your name shows next to the photos you add.</p>
        {name ? <NameForm event={event} value={name} error="" button="Save" /> : null}
        {name && p.faces.enabled ? (
          <>
            <label class="switch-row" id="optin-row">
              <span>
                Find photos I'm in<small>Your face will be matched in this event's photos. Optional, and you can turn it off any time.</small>
              </span>
              <input type="checkbox" role="switch" id="optin-switch" checked={p.faces.opted} />
            </label>
            <p id="optin-status" role="status"></p>
          </>
        ) : null}
      </dialog>
      {raw(expirySheet(event))}
      <dialog id="filter-sheet" class="sheet" aria-label="Filter and sort">
        <form id="view" method="get">
          <fieldset class="needs-photos" hidden={!hasPhotos}>
            <legend>Sort photos</legend>
            {SORTS.map((k) => (
              <Choice name="sort" value={k} checked={p.sort === k} label={SORT_LABELS[k]} />
            ))}
          </fieldset>
          <fieldset hidden={!showUploaders}>
            <legend>Photos by</legend>
            <Choice name="by" value="" checked={p.by === ""} label="Everyone" />
            {p.uploaders.map((u) => (
              <Choice name="by" value={u} checked={u === p.by} label={u} />
            ))}
          </fieldset>
        </form>
        {isHost ? (
          <div id="album-tools">
            <button type="button" id="album-new" class="secondary">
              New album
            </button>
            <button type="button" id="album-rename" class="secondary" hidden>
              Rename album
            </button>
            <button type="button" id="album-delete" class="secondary" hidden>
              Delete album
            </button>
          </div>
        ) : null}
        <button type="button" id="filter-close" class="secondary">
          Close
        </button>
      </dialog>
      {isHost ? (
        <dialog id="album-sheet" class="sheet" aria-label="Add to album">
          <h2>Add to</h2>
          <Choice name="upload-album" value="" label="All photos" />
          {albums.map((a) => (
            <Choice name="upload-album" value={String(a.id)} label={a.name} />
          ))}
          <button type="button" id="album-go">
            Choose photos
          </button>
          <button type="button" id="album-cancel" class="secondary">
            Cancel
          </button>
        </dialog>
      ) : null}
      {isHost ? (
        <>
          <dialog id="album-name-sheet" class="sheet" aria-labelledby="album-name-title">
            <form id="album-name-form">
              <div class="sheet-header">
                <h2 id="album-name-title">New album</h2>
                <button type="button" id="album-name-close" class="text">
                  Cancel
                </button>
              </div>
              <p id="album-name-error" class="error" role="alert" hidden></p>
              <label>
                Album name <input type="text" id="album-name-input" name="name" maxlength={50} required autocomplete="off" />
              </label>
              <button type="submit" id="album-name-save">
                Save
              </button>
            </form>
          </dialog>
          <dialog id="album-delete-sheet" class="sheet" aria-labelledby="album-delete-title">
            <h2 id="album-delete-title">Delete this album?</h2>
            <p class="hint">Its photos stay in All photos.</p>
            <p id="album-delete-error" class="error" role="alert" hidden></p>
            <button type="button" id="album-delete-confirm" class="danger">
              Delete
            </button>
            <button type="button" id="album-delete-cancel" class="secondary">
              Cancel
            </button>
          </dialog>
        </>
      ) : null}
      <dialog id="name-sheet" class="sheet" aria-labelledby="name-title">
        <form id="name-form" method="post" action={`/e/${event.share_token}/name`}>
          <div class="sheet-header">
            <h2 id="name-title">Who's taking these?</h2>
            <button type="button" id="name-close" class="text">
              Cancel
            </button>
          </div>
          <p class="hint">Your name shows next to your photos, likes and comments.</p>
          <p id="name-error" class="error" role="alert" hidden></p>
          <label>
            Your name <input type="text" id="name-input" name="name" maxlength={GUEST_NAME_MAX} required autocomplete="name" autocapitalize="words" enterkeyhint="done" autofocus />
          </label>
          <button type="submit">Save</button>
        </form>
      </dialog>
      <dialog id="upload-sheet" class="sheet" aria-labelledby="upload-title">
        <h2 id="upload-title">Not shared yet</h2>
        <img id="unsent-img" alt="Your photo, not shared yet" />
        <p id="unsent-reason"></p>
        <button type="button" id="unsent-retry">
          Retry
        </button>
        <button type="button" id="unsent-remove" class="secondary">
          Remove
        </button>
        <button type="button" id="upload-close" class="secondary">
          Close
        </button>
      </dialog>
    </>
  );
}

const PRE_ALBUM_SCRIPT = `{
  const m = /^#album-(starred|[0-9]+)$/.exec(location.hash);
  if (m) {
    const style = document.createElement("style");
    style.id = "pre-album";
    style.textContent = m[1] === "starred"
      ? "#grid figure:not([data-starred]) { display: none; } #highlights-note { display: block; }"
      : '#grid figure:not([data-album="' + m[1] + '"]) { display: none; }';
    document.head.append(style);
  }
}`;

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

export function EventDocument({ p }: { p: PageProps }) {
  const { event, isHost, photos } = p;
  const hasPhotos = photos.length > 0 || p.mine || p.by !== "";
  const hasHiddenPhotos = p.reveal !== null && p.reveal.othersCount > 0;
  const isWaiting = !isHost && !p.viewOnly && (hasHiddenPhotos || p.hasPendingOthers);
  return (
    <Layout title={event.name} bodyClass="event" css={REVEAL_CSS} head={<>{raw(guestHead(event))}<style>{raw("@view-transition { navigation: auto; }")}</style><style>{raw(CHALLENGE_STRIP_CSS)}</style></>}>
      {raw(ICON_SPRITE)}
      {isHost ? <AdminBar event={event} /> : null}
      <Band event={event} eventDate={p.eventDate} count={p.total} isHost={isHost} name={p.name} hasPhotos={hasPhotos} />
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
        {p.welcome.note ? <WelcomeNote event={event} note={p.welcome.note} filtered={p.mine || p.by !== ""} /> : null}
        <div id="grid">
          {photos.map((photo) => (
            <Tile event={event} photo={photo} isHost={isHost} />
          ))}
        </div>
        <div id="grid-end" data-total={p.total} data-highlights={p.hasHighlights ? "1" : "0"}></div>
      </div>
      {isWaiting ? (
        <p id="empty" class="to-shutter" hidden={photos.length > 0}>
          Add your first photo
        </p>
      ) : (
        <div id="empty" hidden={photos.length > 0}>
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
      </div>
      <Sheets p={p} hasPhotos={hasPhotos} />
      <div id="flash" aria-hidden="true"></div>
      <p id="toast" role="status" popover="manual"></p>
      <div id="bar">
        <div id="progress">
          <p id="status" hidden></p>
          <p id="upload-announce" role="status"></p>
        </div>
        <input type="file" id="pick" accept="image/*" multiple hidden />
        <button type="button" id="add" aria-label="Add photos" hidden={p.viewOnly}>
          {raw(CAMERA_ICON)}
        </button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: clientScript(p) }} />
      <script type="module" src={clientScriptUrl("viewer")} />
    </Layout>
  );
}

type PageRow = PhotoRow & { total: number; highlights: number };

function photosStatement(env: Env, event: EventRow, name: string, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, offset: number): D1PreparedStatement {
  const isOwn = "(guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))";
  return env.DB.prepare(
    `SELECT id, guest_name, created_at, album_id, starred_at IS NOT NULL AS starred,
      (SELECT COUNT(*) FROM likes WHERE photo_id = photos.id) AS likes,
      (SELECT COUNT(*) FROM comments WHERE photo_id = photos.id) AS comments,
      EXISTS (SELECT 1 FROM likes WHERE photo_id = photos.id AND guest_name = ?1) AS liked,
      COALESCE(${isOwn}, 0) AS mine, approved = 0 AS pending,
      COUNT(*) OVER () AS total, MAX(starred_at IS NOT NULL) OVER () AS highlights
    FROM photos WHERE event_id = ?3 AND ((approved = 1 AND ?4 = 1) OR ${isOwn}) AND (?5 = '' OR guest_name = ?5) AND (?6 = 0 OR ${isOwn}) ORDER BY ${SORT_ORDER[sort]} LIMIT ${PAGE_SIZE} OFFSET ?7`,
  )
    .bind(name, gid, event.id, everyone ? 1 : 0, by, mine ? 1 : 0, offset);
}

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
async function gridFragment(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, everyone: boolean, sort: Sort, by: string, mine: boolean, offset: number): Promise<Response> {
  const result = await photosStatement(env, event, name, gid, everyone, sort, by, mine, offset).all<PageRow>();
  const photos = result.results;
  return renderPage(
    <>
      <Chips sort={sort} by={by} />
      <div id="grid">
        {photos.map((photo) => (
          <Tile event={event} photo={photo} isHost={isHost} />
        ))}
      </div>
      <div id="grid-end" data-total={photos[0]?.total ?? 0} data-highlights={photos[0]?.highlights === 1 ? "1" : "0"}></div>
    </>,
  );
}

async function eventPage(event: EventRow, name: string, isHost: boolean, env: Env, gid: string, reveal: Reveal, sort: Sort = "newest", by = "", mine = false): Promise<Response> {
  const revealed = isRevealed(reveal);
  const everyone = isHost || revealed;
  const [, faces, uploaders, photos, albums, welcome, challenges, others, pending] = await env.DB.batch([
    // Records that a guest opened the page in the same round trip; hosts don't count.
    env.DB.prepare("INSERT OR IGNORE INTO guest_opens (event_id, guest_id, opened_at) SELECT ?1, ?2, ?3 WHERE ?4 = 0").bind(event.id, gid, Date.now(), isHost ? 1 : 0),
    env.DB.prepare(
      "SELECT faces_enabled AS enabled, EXISTS (SELECT 1 FROM face_optins WHERE event_id = events.id AND guest_id = ?) AS opted FROM events WHERE id = ?",
    ).bind(gid, event.id),
    env.DB.prepare(
      "SELECT DISTINCT guest_name FROM photos WHERE event_id = ?1 AND ((approved = 1 AND ?2 = 1) OR guest_id = ?3 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?3)) ORDER BY guest_name",
    ).bind(event.id, everyone ? 1 : 0, gid),
    photosStatement(env, event, name, gid, everyone, sort, by, mine, 0),
    env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id),
    env.DB.prepare(
      "SELECT welcome_note AS note, just_me, (SELECT id FROM photos WHERE id = events.cover_photo_id AND event_id = events.id AND approved = 1 AND (?1 = 1 OR guest_id = ?2 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2))) AS cover FROM events WHERE id = ?3",
    ).bind(everyone ? 1 : 0, gid, event.id),
    challengesStatement(env, event.id, gid),
    env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 1 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)").bind(event.id, gid),
    env.DB.prepare("SELECT EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND approved = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)) AS pending").bind(event.id, gid),
  ]);
  const pageRows = photos.results as PageRow[];
  const facesRow = faces.results[0] as { enabled: number; opted: number } | undefined;
  const welcomeRow = welcome.results[0] as { note: string | null; cover: string | null; just_me: number } | undefined;
  const othersCount = (others.results[0] as { n: number }).n;
  const hasPendingOthers = (pending.results[0] as { pending: number }).pending === 1;
  const props: PageProps = {
    event,
    name,
    isHost,
    sort,
    by,
    mine,
    photos: pageRows,
    total: pageRows[0]?.total ?? 0,
    hasHighlights: pageRows[0]?.highlights === 1,
    albums: albums.results as AlbumRow[],
    challenges: challenges.results as Challenge[],
    uploaders: (uploaders.results as { guest_name: string }[]).map((u) => u.guest_name),
    eventDate: formatEventDate(event.event_date),
    welcome: { note: welcomeRow?.note ?? null, cover: welcomeRow?.cover ?? null },
    faces: { enabled: facesRow?.enabled === 1, opted: facesRow?.opted === 1 },
    viewOnly: welcomeRow?.just_me === 1 && !isHost,
    guestbook: welcomeRow?.just_me !== 1,
    reveal: revealed ? null : { reveal, othersCount },
    hasPendingOthers,
  };
  return renderPage(<EventDocument p={props} />);
}

// JSON that is safe to put inside an inline script.
function jsonForScript(value: string): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function clientScript(p: PageProps): string {
  const { event, isHost, name, sort, by, mine, eventDate } = p;
  const welcomeNote = jsonForScript(p.welcome.note ?? "");
  const facesScript = name && p.faces.enabled
    ? `const optinSwitch = document.getElementById("optin-switch");
optinSwitch.addEventListener("change", async () => {
  const want = optinSwitch.checked;
  const status = document.getElementById("optin-status");
  status.textContent = "";
  const res = await fetch("/e/${event.share_token}/faces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin: want }) }).catch(() => null);
  if (res && res.ok) return;
  optinSwitch.checked = !want;
  status.textContent = "Couldn't save your choice. Try again.";
});`
    : "";
  return `
const IS_HOST = ${isHost};
let GUEST = ${JSON.stringify(name).replace(/</g, "\\u003c")};
let SORT = ${JSON.stringify(sort)};
let BY = ${JSON.stringify(by).replace(/</g, "\\u003c")};
let MINE = ${mine};
const EVENT_DATE = ${JSON.stringify(eventDate).replace(/</g, "\\u003c")};
const expirySheet = document.getElementById("expiry-sheet");
if (expirySheet) {
  document.getElementById("days-left").addEventListener("click", () => expirySheet.showModal());
  document.getElementById("expiry-close").addEventListener("click", () => expirySheet.close());
  document.getElementById("expiry-download").addEventListener("click", () => expirySheet.close());
}
const welcomeCard = document.getElementById("welcome");
if (welcomeCard) {
  const key = "welcome-dismissed-${event.share_token}";
  welcomeCard.hidden = localStorage.getItem(key) === ${welcomeNote};
  document.getElementById("welcome-dismiss").addEventListener("click", () => { localStorage.setItem(key, ${welcomeNote}); welcomeCard.hidden = true; });
}
const nameFormTemplate = document.createElement("template");
nameFormTemplate.innerHTML = ${JSON.stringify(markup(<NameForm event={event} value="" error="" button="Save" />))};
const meSheet = document.getElementById("me-sheet");
const meButton = document.getElementById("me");
const topBand = document.getElementById("top");
function syncBand() {
  const collapsed = topBand.classList.contains("compact");
  if (!collapsed && scrollY > 80) topBand.classList.add("compact");
  else if (collapsed && scrollY < 8) topBand.classList.remove("compact");
}
addEventListener("scroll", syncBand, { passive: true });
syncBand();
meButton.addEventListener("click", () => {
  if (!GUEST) { askName("What's your name?", null, meButton); return; }
  if (!meSheet.querySelector("form")) meSheet.querySelector(".hint").after(...nameFormTemplate.content.cloneNode(true).children);
  meSheet.querySelector("input[name=name]").value = GUEST;
  meSheet.showModal();
});
document.getElementById("me-close").addEventListener("click", () => meSheet.close());
const grid = document.getElementById("grid");
const tabs = [...document.querySelectorAll("#tabs .tab[data-album]")];
const filterSheet = document.getElementById("filter-sheet");
let activeAlbum = "";
let uploadAlbum = "";
function isPressed(t) {
  if (t.dataset.album === "mine") return activeAlbum === "" && MINE;
  if (t.dataset.album === "") return activeAlbum === "" && !MINE;
  return t.dataset.album === activeAlbum;
}
function revealPressedTab() {
  const tab = tabs.find(isPressed);
  if (!tab) return;
  const bar = tab.parentElement.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.left < bar.left) tab.parentElement.scrollLeft -= bar.left - box.left;
  else if (box.right > bar.right) tab.parentElement.scrollLeft += box.right - bar.right;
}
function selectAlbum(id) {
  activeAlbum = tabs.some((t) => t.dataset.album === id && id !== "mine") ? id : "";
  for (const t of tabs) t.setAttribute("aria-pressed", String(isPressed(t)));
  for (const f of grid.children) f.hidden = activeAlbum === "starred" ? f.dataset.starred !== "1" : activeAlbum !== "" && f.dataset.album !== activeAlbum;
  document.getElementById("highlights-note").hidden = activeAlbum !== "starred";
  welcomeCard?.classList.toggle("filtered", activeAlbum !== "" || MINE || BY !== "");
  uploadAlbum = /^[0-9]+$/.test(activeAlbum) ? activeAlbum : "";
  for (const b of document.querySelectorAll("#album-rename, #album-delete")) b.hidden = uploadAlbum === "";
  history.replaceState(null, "", activeAlbum ? "#album-" + activeAlbum : location.pathname + location.search);
  revealPressedTab();
  updateCount();
  showWaiting();
  if (activeAlbum === "" || unloaded === 0) return;
  loadRest().then(() => { if (activeAlbum === id && unloaded === 0) selectAlbum(id); });
}
let viewRequest = 0;
let viewAbort = null;
const VIEW_KEY = "view-${event.share_token}";
async function setView(changes) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  }
  url.hash = "";
  const fragmentUrl = new URL(url);
  fragmentUrl.searchParams.set("fragment", "1");
  const request = ++viewRequest;
  viewAbort?.abort();
  viewAbort = new AbortController();
  document.body.classList.add("switching");
  const res = await fetch(fragmentUrl, { signal: viewAbort.signal }).catch(() => null);
  if (request !== viewRequest) return;
  document.body.classList.remove("switching");
  if (!res || !res.ok) { location.href = url; return; }
  const view = document.createElement("template");
  view.innerHTML = await res.text();
  SORT = url.searchParams.get("sort") || "newest";
  BY = url.searchParams.get("by") || "";
  MINE = url.searchParams.get("mine") === "1";
  history.replaceState(null, "", url);
  localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: SORT, by: BY }));
  const uploading = [...grid.querySelectorAll(".uploading")];
  const newGrid = view.content.getElementById("grid");
  serverLoaded = newGrid.children.length;
  const newEnd = view.content.getElementById("grid-end");
  unloaded = Number(newEnd.dataset.total) - serverLoaded;
  gridEnd.dataset.highlights = newEnd.dataset.highlights;
  grid.replaceChildren(...uploading, ...newGrid.children);
  document.getElementById("chips").replaceWith(view.content.getElementById("chips"));
  for (const input of document.querySelectorAll("#view input")) input.checked = input.value === (input.name === "sort" ? SORT : BY);
  if (document.body.classList.contains("selecting")) {
    for (const b of grid.querySelectorAll("button.open")) b.setAttribute("aria-pressed", "false");
    syncSelection();
  }
  syncStarTab();
  selectAlbum("");
}
const savedView = JSON.parse(localStorage.getItem(VIEW_KEY) || "{}");
const urlHasView = ["sort", "by", "mine"].some((k) => new URLSearchParams(location.search).has(k));
const opensAlbum = location.hash.startsWith("#album-");
if (!urlHasView && !opensAlbum && (savedView.sort || savedView.by)) setView({ sort: savedView.sort === "newest" ? "" : savedView.sort, by: savedView.by });
const PAGE_SIZE = ${PAGE_SIZE};
let serverLoaded = grid.children.length;
const gridEnd = document.getElementById("grid-end");
let unloaded = Number(gridEnd.dataset.total) - serverLoaded;
let loadingPage = null;
function loadMore() {
  if (unloaded <= 0) return Promise.resolve();
  if (loadingPage) return loadingPage;
  const request = viewRequest;
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.set("fragment", "1");
  url.searchParams.set("offset", String(serverLoaded));
  loadingPage = (async () => {
    const res = await fetch(url).catch(() => null);
    if (!res || !res.ok || request !== viewRequest) return;
    const page = document.createElement("template");
    page.innerHTML = await res.text();
    const tiles = [...page.content.getElementById("grid").children];
    const known = new Set([...grid.querySelectorAll("button.open")].map((b) => b.dataset.id));
    const fresh = tiles.filter((f) => !known.has(f.querySelector("button.open").dataset.id));
    const isSelecting = document.body.classList.contains("selecting");
    for (const b of fresh.map((f) => f.querySelector("button.open"))) if (isSelecting) b.setAttribute("aria-pressed", "false");
    serverLoaded += tiles.length;
    unloaded = tiles.length < PAGE_SIZE ? 0 : Math.max(0, unloaded - tiles.length);
    grid.append(...fresh);
    updateCount();
  })().finally(() => { loadingPage = null; });
  return loadingPage;
}
async function loadRest() {
  while (unloaded > 0) {
    const before = serverLoaded;
    await loadMore();
    if (serverLoaded === before) return;
  }
}
const gridEndWatcher = new IntersectionObserver(async (entries) => {
  if (!entries.some((e) => e.isIntersecting)) return;
  const before = serverLoaded;
  await loadMore();
  if (serverLoaded === before) return;
  gridEndWatcher.unobserve(gridEnd);
  gridEndWatcher.observe(gridEnd);
}, { rootMargin: "800px 0px" });
gridEndWatcher.observe(gridEnd);
const SCROLL_KEY = "scroll-${event.share_token}";
history.scrollRestoration = "manual";
function saveScroll() { sessionStorage.setItem(SCROLL_KEY, String(Math.round(scrollY))); }
addEventListener("pagehide", saveScroll);
addEventListener("scroll", () => { clearTimeout(saveScroll.timer); saveScroll.timer = setTimeout(saveScroll, 200); }, { passive: true });
async function restoreScroll() {
  const isBack = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  const saved = Number(sessionStorage.getItem(SCROLL_KEY));
  if (!isBack || !(saved > 0)) return;
  while (unloaded > 0 && document.documentElement.scrollHeight < saved + innerHeight) {
    const before = serverLoaded;
    await loadMore();
    if (serverLoaded === before) break;
  }
  scrollTo(0, saved);
}
restoreScroll();
for (const input of document.querySelectorAll("#view input")) input.addEventListener("change", () => { filterSheet.close(); setView({ [input.name]: input.value }); });
document.body.addEventListener("click", (e) => {
  const chip = e.target.closest("#chips .chip");
  if (chip) setView({ [chip.dataset.clear]: "" });
});
document.getElementById("filter-btn").addEventListener("click", () => filterSheet.showModal());
document.getElementById("filter-close").addEventListener("click", () => filterSheet.close());
function onTab(t) {
  const wantsMine = t.dataset.album === "mine";
  const isAll = t.dataset.album === "";
  if (wantsMine && !MINE) { setView({ mine: "1" }); return; }
  if (isAll && MINE) { setView({ mine: "" }); return; }
  selectAlbum(wantsMine ? "" : t.dataset.album);
}
for (const t of tabs) t.addEventListener("click", () => onTab(t));
function syncStarTab() {
  const has = grid.querySelector("figure[data-starred]") !== null || (unloaded > 0 && gridEnd.dataset.highlights === "1");
  const tab = tabs.find((t) => t.dataset.album === "starred");
  if (has && !tab) {
    const added = document.createElement("button");
    added.type = "button";
    added.className = "tab";
    added.dataset.album = "starred";
    added.setAttribute("aria-pressed", "false");
    added.textContent = "Highlights";
    added.addEventListener("click", () => onTab(added));
    tabs[1].after(added);
    tabs.splice(2, 0, added);
  } else if (!has && tab) {
    if (activeAlbum === "starred") selectAlbum("");
    tab.remove();
    tabs.splice(tabs.indexOf(tab), 1);
  }
}
async function albumRequest(path, name) {
  const res = await fetch("/e/${event.share_token}/albums" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
  if (res.ok) return res;
  showError(albumNameError, (await res.text()) || "Couldn't save the album.");
  return null;
}
const albumNameSheet = document.getElementById("album-name-sheet");
const albumNameInput = document.getElementById("album-name-input");
const albumNameError = document.getElementById("album-name-error");
const albumDeleteSheet = document.getElementById("album-delete-sheet");
const albumDeleteError = document.getElementById("album-delete-error");
let albumNameMode = "new";
function showError(el, message) { el.textContent = message; el.hidden = false; }
function openAlbumNameSheet(mode, current) {
  albumNameMode = mode;
  document.getElementById("album-name-title").textContent = mode === "new" ? "New album" : "Rename album";
  albumNameInput.value = current;
  albumNameError.hidden = true;
  albumNameSheet.showModal();
  albumNameInput.select();
}
document.getElementById("album-new")?.addEventListener("click", () => openAlbumNameSheet("new", ""));
document.getElementById("album-rename")?.addEventListener("click", () => {
  openAlbumNameSheet("rename", tabs.find((t) => t.dataset.album === activeAlbum).textContent);
});
document.getElementById("album-name-close")?.addEventListener("click", () => albumNameSheet.close());
document.getElementById("album-name-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = albumNameInput.value.trim();
  if (!name) { showError(albumNameError, "Enter an album name."); return; }
  if (albumNameMode === "rename") {
    if (!(await albumRequest("/" + activeAlbum + "/rename", name))) return;
    tabs.find((t) => t.dataset.album === activeAlbum).textContent = name;
    albumSheet.querySelector('input[value="' + activeAlbum + '"]').parentElement.lastChild.textContent = " " + name;
    albumNameSheet.close();
    return;
  }
  const res = await albumRequest("", name);
  if (!res) return;
  albumNameSheet.close();
  filterSheet.close();
  addAlbumTab(String((await res.json()).id), name);
});
function addAlbumTab(id, name) {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = "tab";
  tab.dataset.album = id;
  tab.setAttribute("aria-pressed", "false");
  tab.textContent = name;
  tab.addEventListener("click", () => onTab(tab));
  tabs.push(tab);
  document.getElementById("tabs").insertBefore(tab, document.getElementById("guestbook-tab"));
  const choice = document.createElement("label");
  choice.className = "choice";
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "upload-album";
  radio.value = id;
  choice.append(radio, " " + name);
  albumSheet.querySelector("#album-go").before(choice);
  selectAlbum(id);
}
document.getElementById("album-delete")?.addEventListener("click", () => {
  albumDeleteError.hidden = true;
  albumDeleteSheet.showModal();
});
document.getElementById("album-delete-cancel")?.addEventListener("click", () => albumDeleteSheet.close());
document.getElementById("album-delete-confirm")?.addEventListener("click", async () => {
  const res = await fetch("/e/${event.share_token}/albums/" + activeAlbum + "/delete", { method: "POST" });
  if (!res.ok) { showError(albumDeleteError, "Couldn't delete the album."); return; }
  const id = activeAlbum;
  tabs.splice(tabs.findIndex((t) => t.dataset.album === id), 1)[0].remove();
  albumSheet.querySelector('input[value="' + id + '"]').parentElement.remove();
  albumDeleteSheet.close();
  await setView({});
});
const counter = document.getElementById("counter");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;
let shown = Number(counter.textContent);
let rolling = 0;
function showCounter(n) {
  shown = n;
  counter.textContent = String(n).padStart(3, "0");
  counter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
}
function setCounter(n) {
  clearInterval(rolling);
  if (REDUCED_MOTION.matches || n <= shown || n - shown > COUNTER_MAX_STEPS) { showCounter(n); return; }
  rolling = setInterval(() => {
    showCounter(shown + 1);
    if (shown >= n) clearInterval(rolling);
  }, COUNTER_STEP_MS);
}
function updateCount() {
  const n = [...grid.children].filter((f) => !f.hidden && !f.classList.contains("uploading")).length;
  setCounter(activeAlbum === "" ? n + unloaded : n);
  document.getElementById("empty").hidden = n > 0;
  const any = [...grid.children].some((f) => !f.classList.contains("uploading")) || MINE || BY !== "";
  for (const el of document.querySelectorAll(".needs-photos")) el.hidden = !any;
  document.getElementById("filter-btn").hidden = !any && !IS_HOST;
  const hasAlbumTab = !!document.querySelector('#tabs .tab[data-album]:not([data-album=""]):not([data-album="mine"])');
  const hasGuestbookTab = !!document.getElementById("guestbook-tab");
  document.getElementById("tabs").hidden = !any && !hasAlbumTab && !hasGuestbookTab;
}
function setLikeLabel(figure) {
  const like = figure.querySelector("button.like");
  const name = figure.querySelector("button.open").dataset.name;
  const count = Number(like.querySelector(".n").textContent);
  like.setAttribute("aria-label", "Like photo by " + name + ", " + count + (count === 1 ? " like" : " likes"));
}
function addPhoto(id, pending, tile, name = GUEST, mine = true, album = "", at = Date.now()) {
  const figure = document.createElement("figure");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "open";
  button.dataset.id = id;
  const img = document.createElement("img");
  img.src = "/e/${event.share_token}/photos/" + id + "/thumb";
  img.alt = "Photo by " + name;
  button.append(img);
  button.insertAdjacentHTML("beforeend", ${JSON.stringify(markup(<CheckBadge />))});
  if (document.body.classList.contains("selecting")) button.setAttribute("aria-pressed", "false");
  button.dataset.name = name;
  button.dataset.at = String(at);
  figure.dataset.album = mine ? uploadAlbum : album;
  if (mine) figure.dataset.mine = "1";
  figure.hidden = activeAlbum === "starred" || (activeAlbum !== "" && figure.dataset.album !== activeAlbum) || (BY !== "" && BY !== name);
  figure.append(button);
  if (pending) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(markup(<PendingLabel />))});
  figure.insertAdjacentHTML("beforeend", ${JSON.stringify(markup(<LikeButton liked={false} count={0} name="" />))});
  setLikeLabel(figure);
  if (IS_HOST) figure.insertAdjacentHTML("beforeend", ${JSON.stringify(markup(<StarButton starred={false} />))});
  if (tile) tile.replaceWith(figure);
  else if (SORT === "newest") grid.prepend(figure); else grid.append(figure);
  figure.classList.add("arrived");
  updateCount();
}
const NEW_PHOTOS_CHECK_MS = 15000;
const newPhotosButton = document.getElementById("new-photos");
let waitingPhotos = [];
let newestChecked = "";
async function checkNewPhotos() {
  if (document.hidden || MINE) return;
  const query = newestChecked === "" ? "" : "?after=" + encodeURIComponent(newestChecked);
  const res = await fetch("/e/${event.share_token}/slideshow/photos" + query).catch(() => null);
  if (!res || !res.ok) return;
  const known = new Set([...grid.querySelectorAll("button.open")].map((b) => b.dataset.id));
  const listed = (await res.json()).photos;
  if (listed.length > 0) newestChecked = listed[listed.length - 1].id;
  const waitingIds = new Set(query === "" ? [] : waitingPhotos.map((p) => p.id));
  const isFirstListing = query === "";
  const hasUnloaded = unloaded > 0;
  const fresh = isFirstListing && hasUnloaded ? [] : listed.filter((p) => !known.has(p.id) && !waitingIds.has(p.id) && (BY === "" || p.name === BY));
  waitingPhotos = query === "" ? fresh : [...waitingPhotos, ...fresh];
  showWaiting();
}
function showWaiting() {
  const inTab = waitingPhotos.filter((p) => activeAlbum === "" || p.album === activeAlbum).length;
  newPhotosButton.hidden = inTab === 0;
  newPhotosButton.textContent = inTab === 1 ? "1 new photo" : inTab + " new photos";
}
newPhotosButton.addEventListener("click", () => {
  for (const p of waitingPhotos) addPhoto(p.id, false, null, p.name, false, p.album, p.at);
  waitingPhotos = [];
  newPhotosButton.hidden = true;
});
setInterval(checkNewPhotos, NEW_PHOTOS_CHECK_MS);
document.addEventListener("visibilitychange", checkNewPhotos);
const SWIPE_DISTANCE = 50;
const viewer = document.getElementById("viewer");
let opener = null;
const full = document.getElementById("full");
let current = null;
let warmed = null;
function warmAhead(figure, key) {
  const next = neighbour(figure, key);
  const target = next && neighbour(next.closest("figure"), key);
  if (!target) return;
  warmed = new Image();
  warmed.fetchPriority = "low";
  warmed.src = "/e/${event.share_token}/photos/" + target.dataset.id + "/display";
}
function show(button) {
  if (!button) return;
  const isGoingBack = !!current && !!(button.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING);
  current = button;
  const base = "/e/${event.share_token}/photos/" + button.dataset.id + "/original";
  const shown = "/e/${event.share_token}/photos/" + button.dataset.id + "/display";
  const fullSlide = document.getElementById("slide-full");
  document.getElementById("placeholder").src = button.querySelector("img").src;
  fullSlide.classList.add("loading");
  full.src = shown;
  if (full.complete && full.naturalWidth > 0) fullSlide.classList.remove("loading");
  full.alt = button.querySelector("img").alt;
  document.getElementById("who").textContent = button.dataset.name;
  document.getElementById("when").textContent = photoTime(Number(button.dataset.at), Date.now());
  const shownFigures = [...grid.children].filter((f) => f.tagName === "FIGURE" && !f.hidden && f.querySelector("button.open"));
  const place = shownFigures.indexOf(button.closest("figure")) + 1;
  const totalShown = shownFigures.length + (activeAlbum === "" ? unloaded : 0);
  document.getElementById("position").textContent = place > 0 ? place + " of " + totalShown : "";
  document.getElementById("delete").hidden = !IS_HOST && button.closest("figure").dataset.mine !== "1";
  document.getElementById("download").href = base + "?download=1";
  const figure = button.closest("figure");
  const before = neighbour(figure, "previousElementSibling");
  const after = neighbour(figure, "nextElementSibling");
  document.getElementById("prev").hidden = !before;
  document.getElementById("next").hidden = !after;
  fillSlide("prev", before);
  fillSlide("next", after);
  warmAhead(figure, isGoingBack ? "previousElementSibling" : "nextElementSibling");
  const isNearEnd = !after || !neighbour(after.closest("figure"), "nextElementSibling");
  if (isNearEnd && unloaded > 0) {
    loadMore().then(() => {
      if (current !== button) return;
      const more = neighbour(figure, "nextElementSibling");
      document.getElementById("next").hidden = !more;
      fillSlide("next", more);
    });
  }
  if (viewer.open) centerStage();
  syncLike();
  syncStar();
  document.getElementById("comments").replaceChildren();
  showCommentCount(Number(figure.dataset.comments || 0));
  if (commentsOpen() || WIDE.matches) loadComments();
}
const stage = document.getElementById("stage");
full.addEventListener("load", () => document.getElementById("slide-full").classList.remove("loading"));
full.addEventListener("error", () => document.getElementById("slide-full").classList.remove("loading"));
function fillSlide(side, button) {
  const slide = document.getElementById("slide-" + side);
  const img = document.getElementById(side + "-img");
  slide.hidden = !button;
  if (button) img.src = "/e/${event.share_token}/photos/" + button.dataset.id + "/display";
  else img.removeAttribute("src");
}
function centerStage() { viewer.dispatchEvent(new Event("viewer-center")); }
viewer.addEventListener("viewer-step", (e) => {
  const key = e.detail < 0 ? "previousElementSibling" : "nextElementSibling";
  const target = neighbour(current.closest("figure"), key);
  if (target) show(target);
  else centerStage();
  revealBar();
});
viewer.addEventListener("viewer-activity", () => revealBar());
viewer.addEventListener("viewer-close", () => closeViewer());
stage.addEventListener("click", () => revealBar());
function tileImage(button) { return button?.querySelector("img"); }
function transition(tile, opening, change) {
  viewer.dispatchEvent(new CustomEvent("viewer-transition", { detail: { tile, opening, change } }));
}
function openViewer(button) {
  opener = button;
  show(button);
  history.pushState({ viewer: true }, "");
  transition(tileImage(button), true, () => { viewer.showModal(); centerStage(); });
  revealBar();
}
window.addEventListener("popstate", () => { if (!history.state?.viewer) closeViewer(); });
viewer.addEventListener("close", () => {
  if (history.state?.viewer) history.back();
});
function closeViewer() {
  if (!viewer.open) return;
  transition(tileImage(current), false, () => viewer.close());
}
const commentCache = new Map();
async function loadComments() {
  const id = current.dataset.id;
  if (!commentCache.has(id)) {
    const res = await fetch(commentsUrl(id));
    if (!res.ok) return;
    commentCache.set(id, (await res.json()).comments);
  }
  if (current.dataset.id !== id) return;
  const box = document.getElementById("comments");
  box.replaceChildren();
  for (const c of commentCache.get(id)) box.append(commentRow(id, c));
  setCommentCount(commentCache.get(id).length);
}
function setCommentCount(n) {
  current.closest("figure").dataset.comments = n;
  showCommentCount(n);
}
function showCommentCount(n) {
  document.getElementById("comment-count").textContent = n;
  document.getElementById("comments-btn-count").textContent = n;
  document.getElementById("comments-btn").setAttribute("aria-label", "Comments, " + n);
}
const WIDE = matchMedia("(min-width: 900px)");
const commentsPanel = document.getElementById("comments-panel");
const commentsScrim = document.getElementById("comments-scrim");
const commentsBtn = document.getElementById("comments-btn");
function placeCommentsAboveKeyboard() {
  const vv = window.visualViewport;
  const offset = vv && !WIDE.matches ? keyboardOffset(window.innerHeight, vv) : 0;
  commentsPanel.style.bottom = offset ? offset + "px" : "";
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", placeCommentsAboveKeyboard);
  window.visualViewport.addEventListener("scroll", placeCommentsAboveKeyboard);
}
function commentsOpen() { return commentsPanel.classList.contains("open"); }
function openComments() {
  commentsPanel.classList.add("open");
  commentsScrim.hidden = false;
  loadComments();
  document.getElementById("comment-input").focus();
}
function closeComments() {
  if (!commentsOpen()) return;
  commentsPanel.classList.remove("open");
  commentsPanel.style.bottom = "";
  commentsScrim.hidden = true;
  commentsBtn.focus();
}
commentsBtn.addEventListener("click", openComments);
commentsScrim.addEventListener("click", closeComments);
document.getElementById("comments-close").addEventListener("click", closeComments);
let commentsStartY = null;
function dragCommentsTo(dy) {
  commentsPanel.style.transform = dy > 0 ? "translateY(" + dy + "px)" : "";
}
function endCommentsDrag(e) {
  if (commentsStartY === null) return;
  const dy = e.clientY - commentsStartY;
  commentsStartY = null;
  if (e.type === "pointerup" && dy > SWIPE_DISTANCE) {
    commentsPanel.style.transform = "";
    closeComments();
    return;
  }
  commentsPanel.classList.add("springing");
  commentsPanel.style.transform = "";
  setTimeout(() => commentsPanel.classList.remove("springing"), 200);
}
commentsPanel.addEventListener("pointerdown", (e) => {
  if (WIDE.matches) return;
  commentsPanel.classList.remove("springing");
  commentsStartY = e.clientY;
});
commentsPanel.addEventListener("pointermove", (e) => {
  if (commentsStartY !== null) dragCommentsTo(e.clientY - commentsStartY);
});
commentsPanel.addEventListener("pointerup", endCommentsDrag);
commentsPanel.addEventListener("pointercancel", endCommentsDrag);
commentsPanel.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || WIDE.matches) return;
  const stops = [...commentsPanel.querySelectorAll("input, button")].filter((el) => !el.disabled);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
viewer.addEventListener("cancel", (e) => {
  if (!commentsOpen() || WIDE.matches) return;
  e.preventDefault();
  closeComments();
});
WIDE.addEventListener("change", () => {
  if (!WIDE.matches) return;
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  if (current && viewer.open) loadComments();
});
function commentsUrl(id) { return "/e/${event.share_token}/photos/" + id + "/comments"; }
${commentInitials.toString()}
${commentTime.toString()}
${keyboardOffset.toString()}
${photoTime.toString()}
function commentRow(photoId, c) {
  const row = document.createElement("div");
  row.className = "comment";
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = commentInitials(c.guest_name);
  const text = document.createElement("p");
  const by = document.createElement("span");
  by.className = "by";
  by.textContent = c.guest_name;
  text.append(by, document.createTextNode(c.body));
  row.append(avatar, text);
  if (c.created_at) {
    const when = document.createElement("time");
    when.dateTime = new Date(c.created_at).toISOString();
    when.textContent = commentTime(c.created_at, Date.now());
    row.append(when);
  }
  if (IS_HOST) {
    const del = document.createElement("button");
    del.type = "button";
    del.className = "secondary";
    del.textContent = "Delete";
    del.setAttribute("aria-label", "Delete comment");
    del.addEventListener("click", async () => {
      const res = await fetch(commentsUrl(photoId) + "/" + c.id + "/delete", { method: "POST" });
      if (!res.ok) return;
      row.remove();
      const left = commentCache.get(photoId).filter((x) => x.id !== c.id);
      commentCache.set(photoId, left);
      if (current.dataset.id === photoId) setCommentCount(left.length);
    });
    row.append(del);
  }
  return row;
}
const COMMENT_MAX = ${COMMENT_MAX};
const COMMENT_COUNT_FROM = ${COMMENT_COUNT_FROM};
function updateCommentCount() {
  const length = document.getElementById("comment-input").value.length;
  const count = document.getElementById("comment-chars");
  count.hidden = length < COMMENT_COUNT_FROM;
  count.textContent = length + " / " + COMMENT_MAX;
}
document.getElementById("comment-input").addEventListener("input", updateCommentCount);
document.getElementById("comment-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!GUEST) { askName("What's your name?", () => e.target.requestSubmit()); return; }
  const input = document.getElementById("comment-input");
  const id = current.dataset.id;
  const button = e.target.querySelector("button");
  if (button.disabled) return;
  const idleLabel = button.textContent;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = "Posting…";
  let res;
  try {
    res = await fetch(commentsUrl(id), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: input.value }) });
  } catch (err) {
    res = { ok: false };
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = idleLabel;
  }
  if (!res.ok) { showToast("Couldn't post the comment."); return; }
  input.value = "";
  updateCommentCount();
  const posted = await res.json();
  if (commentCache.has(id)) commentCache.get(id).push(posted);
  if (current.dataset.id === id) {
    document.getElementById("comments").append(commentRow(id, posted));
    setCommentCount(document.getElementById("comments").children.length);
  }
});
function syncLike() {
  const src = current.closest("figure").querySelector("button.like");
  const dst = document.getElementById("like-full");
  dst.setAttribute("aria-pressed", src.getAttribute("aria-pressed"));
  const count = src.querySelector(".n").textContent;
  dst.querySelector(".n").textContent = count;
  document.getElementById("like-label").textContent = count === "1" ? "Like" : "Likes";
}
function syncStar() {
  const dst = document.getElementById("star-full");
  if (!dst) return;
  const starred = current.closest("figure").dataset.starred === "1";
  dst.setAttribute("aria-pressed", String(starred));
}
const HIGHLIGHT_NOTE_KEY = "highlight-note-${event.share_token}";
function announceFirstHighlight() {
  if (localStorage.getItem(HIGHLIGHT_NOTE_KEY)) return;
  localStorage.setItem(HIGHLIGHT_NOTE_KEY, "1");
  const note = document.getElementById("highlight-note");
  note.textContent = "Added to Highlights. Everyone at the event can see these.";
  note.classList.add("show");
  setTimeout(() => note.classList.remove("show"), 4000);
}
async function toggleStar(figure) {
  const button = figure.querySelector("button.star");
  const id = figure.querySelector("button.open").dataset.id;
  const starred = figure.dataset.starred !== "1";
  const res = await fetch("/e/${event.share_token}/photos/" + id + "/star", { method: starred ? "POST" : "DELETE" });
  if (!res.ok) return;
  if (starred) figure.dataset.starred = "1"; else delete figure.dataset.starred;
  button.setAttribute("aria-pressed", String(starred));
  if (starred) announceFirstHighlight();
  if (current && current.closest("figure") === figure) syncStar();
  if (activeAlbum === "starred") figure.hidden = !starred;
  syncStarTab();
  updateCount();
}
document.getElementById("star-full")?.addEventListener("click", () => toggleStar(current.closest("figure")));
async function toggleLike(figure) {
  if (!GUEST) { askName("What's your name?", () => toggleLike(figure)); return; }
  const button = figure.querySelector("button.like");
  const id = figure.querySelector("button.open").dataset.id;
  if (likesInFlight.has(id)) return;
  const countEl = button.querySelector(".n");
  const wasLiked = button.getAttribute("aria-pressed") === "true";
  const oldCount = countEl.textContent;
  const showLike = (isLiked, count) => {
    button.setAttribute("aria-pressed", String(isLiked));
    countEl.textContent = count;
    setLikeLabel(figure);
    if (current && current.closest("figure") === figure) syncLike();
  };
  showLike(!wasLiked, String(Math.max(0, Number(oldCount) + (wasLiked ? -1 : 1))));
  likesInFlight.add(id);
  try {
    const res = await fetch("/e/${event.share_token}/photos/" + id + "/like", { method: wasLiked ? "DELETE" : "POST" });
    if (!res.ok) { showLike(wasLiked, oldCount); return; }
    const data = await res.json();
    showLike(data.liked, data.count);
  } catch {
    showLike(wasLiked, oldCount);
  } finally {
    likesInFlight.delete(id);
  }
}
const likesInFlight = new Set();
document.getElementById("like-full").addEventListener("click", () => toggleLike(current.closest("figure")));
const SELECTION_MAX = ${SELECTION_MAX};
const TOAST_MS = 4000;
const toastEl = document.getElementById("toast");
let toastTimer = 0;
function showToast(message) {
  toastEl.textContent = message;
  if (toastEl.matches(":popover-open")) toastEl.hidePopover();
  toastEl.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidePopover(); }, TOAST_MS);
}
const SHARE_MAX = 10;
const selectBar = document.getElementById("selectbar");
const selectToggle = document.getElementById("select-toggle");
const shareButton = document.getElementById("selected-share");
const canShareFiles = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }));
function selectedIds() { return [...grid.querySelectorAll("figure.selected button.open")].map((b) => b.dataset.id); }
function visibleFigures() { return [...grid.querySelectorAll("figure")].filter((f) => f.offsetParent !== null && f.querySelector("button.open")); }
function allVisibleSelected() { const figures = visibleFigures(); return unloaded === 0 && figures.length > 0 && figures.every((f) => f.classList.contains("selected")); }
function syncSelection() {
  const n = selectedIds().length;
  document.getElementById("select-all").textContent = allVisibleSelected() ? "Deselect all" : "Select all";
  document.getElementById("selected-count").textContent = n + " selected";
  const downloadButton = document.getElementById("selected-download");
  const downloadLabel = n === 0 ? "Download" : "Download " + n;
  downloadButton.disabled = n === 0;
  downloadButton.textContent = downloadLabel;
  downloadButton.setAttribute("aria-label", downloadLabel);
  shareButton.hidden = !canShareFiles || n === 0 || n > SHARE_MAX;
}
function setSelecting(on) {
  document.body.classList.toggle("selecting", on);
  selectBar.hidden = !on;
  for (const b of grid.querySelectorAll("button.open")) {
    if (on) b.setAttribute("aria-pressed", "false"); else b.removeAttribute("aria-pressed");
  }
  if (!on) for (const f of grid.querySelectorAll("figure.selected")) f.classList.remove("selected");
  syncSelection();
}
selectToggle.addEventListener("click", () => setSelecting(!document.body.classList.contains("selecting")));
document.getElementById("select-cancel").addEventListener("click", () => setSelecting(false));
document.addEventListener("keydown", (e) => {
  const isEscape = e.key === "Escape";
  const isSelecting = document.body.classList.contains("selecting");
  const isOverlayOpen = document.querySelector("dialog[open]") !== null;
  if (isEscape && isSelecting && !isOverlayOpen) setSelecting(false);
});
document.getElementById("select-all").addEventListener("click", async () => {
  await loadRest();
  const figures = visibleFigures();
  const chosen = allVisibleSelected() ? [] : figures.slice(0, SELECTION_MAX);
  if (chosen.length < figures.length && chosen.length > 0) showToast("You can select up to " + SELECTION_MAX + " photos at a time.");
  for (const f of figures) {
    const isSelected = chosen.includes(f);
    f.classList.toggle("selected", isSelected);
    f.querySelector("button.open").setAttribute("aria-pressed", String(isSelected));
  }
  syncSelection();
});
const downloadLink = document.getElementById("download");
let isSavingPhoto = false;
downloadLink.addEventListener("click", async (e) => {
  if (!canShareFiles) return;
  e.preventDefault();
  if (isSavingPhoto) return;
  isSavingPhoto = true;
  downloadLink.setAttribute("aria-busy", "true");
  downloadLink.classList.add("busy");
  const url = downloadLink.href;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("fetch failed");
    const blob = await response.blob();
    const savedName = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "");
    const file = new File([blob], savedName ? savedName[1] : current.dataset.id.slice(0, 8) + "." + (blob.type.split("/")[1] || "jpg"), { type: blob.type });
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error && error.name === "AbortError") return;
    window.location.href = url;
  } finally {
    isSavingPhoto = false;
    downloadLink.removeAttribute("aria-busy");
    downloadLink.classList.remove("busy");
  }
});
document.getElementById("selected-download").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = "/e/${event.share_token}/photos.zip?ids=" + selectedIds().join(",");
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
});
shareButton.addEventListener("click", async () => {
  if (shareButton.disabled) return;
  shareButton.disabled = true;
  shareButton.classList.add("busy");
  shareButton.setAttribute("aria-busy", "true");
  try {
    const files = await Promise.all(selectedIds().map(async (id) => {
      const response = await fetch("/e/${event.share_token}/photos/" + id + "/original");
      if (!response.ok) throw new Error("fetch failed");
      const blob = await response.blob();
      return new File([blob], id.slice(0, 8) + "." + (blob.type.split("/")[1] || "jpg"), { type: blob.type });
    }));
    await navigator.share({ files });
  } catch (error) {
    if (error && error.name === "AbortError") return;
    showToast("Couldn't share the photos. Try again.");
  } finally {
    shareButton.disabled = false;
    shareButton.classList.remove("busy");
    shareButton.removeAttribute("aria-busy");
  }
});
const LONG_PRESS_MS = 500;
let pressTimer = 0;
let isLongPressed = false;
function cancelPress() { clearTimeout(pressTimer); }
grid.addEventListener("touchstart", (e) => {
  cancelPress();
  const figure = e.target.closest("figure");
  const isTile = figure !== null && figure.querySelector("button.open") !== null;
  const isFirstFinger = e.touches.length === 1;
  if (!isTile || !isFirstFinger || document.body.classList.contains("selecting")) return;
  pressTimer = setTimeout(() => {
    isLongPressed = true;
    setSelecting(true);
    figure.classList.add("selected");
    figure.querySelector("button.open").setAttribute("aria-pressed", "true");
    syncSelection();
  }, LONG_PRESS_MS);
}, { passive: true });
grid.addEventListener("touchmove", cancelPress, { passive: true });
grid.addEventListener("touchend", () => { cancelPress(); setTimeout(() => { isLongPressed = false; }, 400); });
grid.addEventListener("touchcancel", cancelPress);
grid.addEventListener("contextmenu", (e) => { if (e.target.closest("button.open")) e.preventDefault(); });
grid.addEventListener("click", (e) => {
  if (isLongPressed) { isLongPressed = false; e.preventDefault(); return; }
  if (document.body.classList.contains("selecting")) {
    const figure = e.target.closest("figure");
    if (!figure) return;
    if (!figure.classList.contains("selected") && selectedIds().length >= SELECTION_MAX) { showToast("You can select up to " + SELECTION_MAX + " photos at a time."); return; }
    const isSelected = figure.classList.toggle("selected");
    figure.querySelector("button.open").setAttribute("aria-pressed", String(isSelected));
    syncSelection();
    return;
  }
  const star = e.target.closest("button.star");
  if (star) { toggleStar(star.closest("figure")); return; }
  const like = e.target.closest("button.like");
  if (like) { toggleLike(like.closest("figure")); return; }
  const button = e.target.closest("button.open");
  if (!button) return;
  openViewer(button);
});
const deleteSheet = document.getElementById("delete-sheet");
document.getElementById("delete").addEventListener("click", () => {
  document.getElementById("delete-title").textContent = IS_HOST ? "Delete this photo for everyone? This can't be undone." : "Delete your photo? This can't be undone.";
  deleteSheet.showModal();
});
document.getElementById("delete-cancel").addEventListener("click", () => deleteSheet.close());
document.getElementById("delete-x").addEventListener("click", () => deleteSheet.close());
deleteSheet.addEventListener("click", (e) => { if (e.target === deleteSheet) deleteSheet.close(); });
deleteSheet.addEventListener("close", () => document.getElementById("delete").focus());
deleteSheet.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const stops = [...deleteSheet.querySelectorAll("button")];
  const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
  if (document.activeElement !== edge) return;
  e.preventDefault();
  (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
});
let sheetStartY = null;
deleteSheet.addEventListener("pointerdown", (e) => { sheetStartY = e.clientY; });
deleteSheet.addEventListener("pointerup", (e) => {
  if (sheetStartY !== null && e.clientY - sheetStartY >= SWIPE_DISTANCE) deleteSheet.close();
  sheetStartY = null;
});
document.getElementById("delete-confirm").addEventListener("click", async () => {
  const res = await fetch("/e/${event.share_token}/photos/" + current.dataset.id + "/delete", { method: "POST" });
  if (!res.ok) { showToast("Couldn't delete the photo."); return; }
  const figure = current.closest("figure");
  opener = neighbour(figure, "nextElementSibling") || neighbour(figure, "previousElementSibling") || document.getElementById("add");
  figure.remove();
  serverLoaded--;
  deleteSheet.close();
  viewer.close();
  updateCount();
});
function neighbour(figure, key) {
  let f = figure[key];
  while (f?.hidden) f = f[key];
  return f?.querySelector("button.open");
}
document.getElementById("prev").addEventListener("click", () => show(neighbour(current.closest("figure"), "previousElementSibling")));
document.getElementById("next").addEventListener("click", () => show(neighbour(current.closest("figure"), "nextElementSibling")));
document.getElementById("close").addEventListener("click", closeViewer);
selectAlbum(location.hash.startsWith("#album-") ? location.hash.slice(7) : "");
document.getElementById("pre-album")?.remove();
viewer.addEventListener("close", () => {
  for (const img of [full, document.getElementById("prev-img"), document.getElementById("next-img")]) img.removeAttribute("src");
  clearTimeout(barTimer);
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  opener?.focus();
});
const BAR_HIDE_MS = 3000;
const viewerBar = document.getElementById("viewer-bar");
let barTimer = 0;
let barHovered = false;
function revealBar() {
  viewer.classList.remove("bar-away");
  viewerBar.classList.remove("away");
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    const hasFocus = viewerBar.contains(document.activeElement) || commentsPanel.contains(document.activeElement);
    if (barHovered || hasFocus || deleteSheet.open || commentsOpen()) { revealBar(); return; }
    viewer.classList.add("bar-away");
    viewerBar.classList.add("away");
  }, BAR_HIDE_MS);
}
viewerBar.addEventListener("pointerenter", () => { barHovered = true; revealBar(); });
viewerBar.addEventListener("pointerleave", () => { barHovered = false; revealBar(); });
for (const part of [viewerBar, commentsPanel]) {
  part.addEventListener("focusin", revealBar);
  part.addEventListener("focusout", revealBar);
}
document.getElementById("comments").addEventListener("scroll", revealBar);
viewerBar.addEventListener("click", revealBar);
viewer.addEventListener("keydown", (e) => {
  if (deleteSheet.open || e.target.matches("input")) return;
  if (e.key === "ArrowRight") document.getElementById("next").click();
  else if (e.key === "ArrowLeft") document.getElementById("prev").click();
  else return;
  revealBar();
});
const THUMB_SIZE = 400;
const DISPLAY_SIZE = 1600;
${facesScript}
let digestDone = false;
const digestForm = document.getElementById("digest");
digestForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const note = document.getElementById("digest-status");
  const res = await fetch("/e/${event.share_token}/digest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: document.getElementById("digest-email").value }) });
  if (!res.ok) { note.textContent = "Please check the email address and try again."; return; }
  digestDone = true;
  digestForm.innerHTML = "<p role='status'>Thanks! We'll email you at most once a day.</p>";
});
const status = document.getElementById("status");
const albumSheet = document.getElementById("album-sheet");
albumSheet?.querySelector("#album-go").addEventListener("click", () => { uploadAlbum = albumSheet.querySelector("input:checked").value; albumSheet.close(); pick.click(); });
albumSheet?.querySelector("#album-cancel").addEventListener("click", () => albumSheet.close());
const pick = document.getElementById("pick");
const flash = document.getElementById("flash");
const shutter = document.getElementById("add");
const nameSheet = document.getElementById("name-sheet");
const nameForm = document.getElementById("name-form");
const nameInput = document.getElementById("name-input");
const nameError = document.getElementById("name-error");
const uploadSheet = document.getElementById("upload-sheet");
const hostShare = document.getElementById("host-share-link");
if (hostShare) {
  hostShare.addEventListener("click", async () => {
    const { link, name } = hostShare.dataset;
    if (navigator.share) { navigator.share({ title: name, text: name, url: link }).catch(() => {}); return; }
    await navigator.clipboard.writeText(link).catch(() => {});
    showToast("Link copied");
  });
  document.getElementById("host-show-qr").addEventListener("click", () => document.getElementById("host-qr-sheet").showModal());
}
const SWIPE_CLOSE = 60;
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
  const isScrolledInside = (target) => {
    for (let el = target; el && el !== sheet.parentNode; el = el.parentElement) {
      if (el.scrollTop > 0) return true;
    }
    return false;
  };
  const beginDrag = (y, target) => {
    sheet.classList.remove("springing");
    startY = isScrolledInside(target) ? null : y;
  };
  const moveDrag = (y) => {
    if (startY === null) return false;
    const dy = y - startY;
    sheet.style.transform = dy > 0 ? "translateY(" + dy + "px)" : "";
    return dy > 0;
  };
  const endDrag = (y, isCancelled) => {
    if (startY === null) return;
    const dy = y - startY;
    startY = null;
    if (!isCancelled && dy > SWIPE_CLOSE) {
      sheet.style.transform = "";
      sheet.close();
      return;
    }
    sheet.classList.add("springing");
    sheet.style.transform = "";
    setTimeout(() => sheet.classList.remove("springing"), 200);
  };
  // Touch has its own handlers so a drag can stop the sheet from scrolling.
  sheet.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") beginDrag(e.clientY, e.target); });
  sheet.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") moveDrag(e.clientY); });
  sheet.addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") endDrag(e.clientY, false); });
  sheet.addEventListener("pointercancel", (e) => { if (e.pointerType !== "touch") endDrag(e.clientY, true); });
  let lastTouchY = 0;
  sheet.addEventListener("touchstart", (e) => { lastTouchY = e.touches[0].clientY; beginDrag(lastTouchY, e.target); }, { passive: true });
  sheet.addEventListener("touchmove", (e) => {
    lastTouchY = e.touches[0].clientY;
    const isDragging = moveDrag(lastTouchY);
    if (isDragging && e.cancelable) e.preventDefault();
  }, { passive: false });
  sheet.addEventListener("touchend", () => endDrag(lastTouchY, false));
  sheet.addEventListener("touchcancel", () => endDrag(lastTouchY, true));
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll("input, textarea, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
  });
  const showSheet = sheet.showModal.bind(sheet);
  sheet.showModal = () => {
    if (!history.state?.sheet) history.pushState({ sheet: true }, "");
    showSheet();
  };
  sheet.addEventListener("close", () => {
    (sheet === meSheet ? meButton : sheet === nameSheet ? nameOpener : shutter).focus();
    // Wait a tick: another sheet may open right after this one closes.
    setTimeout(() => {
      const isAnySheetOpen = document.querySelector("dialog.sheet[open]") !== null;
      if (!isAnySheetOpen && history.state?.sheet) history.back();
    });
  });
}
window.addEventListener("popstate", () => {
  for (const sheet of document.querySelectorAll("dialog.sheet[open]")) sheet.close();
});
document.getElementById("name-close").addEventListener("click", () => nameSheet.close());
document.addEventListener("guestbook-need-name", (e) => { if (GUEST) e.detail(); else askName("Who's writing?", e.detail); });
let afterName = null;
let nameOpener = shutter;
function askName(title, then, opener = shutter) {
  afterName = then;
  nameOpener = opener;
  document.getElementById("name-title").textContent = title;
  nameError.hidden = true;
  nameSheet.showModal();
}
shutter.addEventListener("click", () => {
  if (GUEST && albumSheet && albumSheet.querySelectorAll("input").length > 1) { for (const r of albumSheet.querySelectorAll("input")) r.checked = r.value === uploadAlbum; albumSheet.showModal(); return; }
  if (GUEST) { pick.click(); return; }
  askName("Who's taking these?", () => pick.click());
});
nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = nameInput.value.trim();
  const problem = !value ? "Please enter your name." : value.length > ${GUEST_NAME_MAX} ? "Your name must be ${GUEST_NAME_MAX} characters or fewer." : "";
  nameError.hidden = !problem;
  nameError.textContent = problem;
  if (problem) return;
  document.cookie = "${GUEST_COOKIE}=" + encodeURIComponent(value) + "; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax";
  GUEST = value;
  meButton.setAttribute("aria-label", "Change your name, now " + value);
  document.getElementById("me-initial").textContent = (new Intl.Segmenter().segment(value)[Symbol.iterator]().next().value?.segment ?? "").toUpperCase();
  document.getElementById("me-name").textContent = value;
  nameSheet.close();
  const next = afterName;
  afterName = null;
  next?.();
});
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const unsent = [];
const MAX_AT_ONCE = 2;
let inFlight = 0;
let total = 0;
let finished = 0;
let failed = 0;
let blocked = 0;
const SUCCESS_STATUS_MS = 4000;
let hideStatusTimer = 0;
const uploadAnnounce = document.getElementById("upload-announce");
let announcedQuarter = -1;
function announcePoint(done, count) { return Math.floor((done * 4) / count); }
function announce(text) { announcedQuarter = -1; uploadAnnounce.textContent = text; }
function warnBeforeLeaving(event) { event.preventDefault(); event.returnValue = ""; }
function showStatus() {
  clearTimeout(hideStatusTimer);
  status.hidden = total === 0;
  const isUploading = finished + failed + blocked < total;
  globalThis.onbeforeunload = isUploading ? warnBeforeLeaving : null;
  if (isUploading) {
    status.textContent = "Uploading " + (finished + 1) + " of " + (total - failed - blocked);
    const point = announcePoint(finished, total);
    if (point === announcedQuarter) return;
    announcedQuarter = point;
    uploadAnnounce.textContent = status.textContent;
    return;
  }
  if (!failed && !blocked) {
    status.textContent = "All " + total + " uploaded";
    announce(status.textContent);
    hideStatusTimer = setTimeout(() => { status.hidden = true; }, SUCCESS_STATUS_MS);
    return;
  }
  if (!failed) { status.textContent = blocked + (blocked === 1 ? " photo can't be uploaded. Tap it to see why." : " photos can't be uploaded. Tap one to see why."); announce(status.textContent); return; }
  const button = document.createElement("button");
  button.type = "button";
  const waitingOnLimit = unsent.some((i) => i.state === "failed" && i.limited);
  button.textContent = waitingOnLimit ? failed + " waiting for the hourly limit, will retry in a while. Tap to retry now" : failed + " didn't upload, tap to retry";
  button.addEventListener("click", () => { for (const item of unsent.filter((i) => i.state === "failed" && !i.final)) retryItem(item); });
  status.replaceChildren(button);
  announce(button.textContent);
}
const UNSENT_STORE = "unsent";
function openUnsentDb() {
  return new Promise((resolve) => {
    if (!window.indexedDB) { resolve(null); return; }
    const req = indexedDB.open("photo-app-unsent", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(UNSENT_STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}
const unsentDb = openUnsentDb();
async function unsentRequest(mode, act) {
  const db = await unsentDb;
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(UNSENT_STORE, mode);
      const req = act(tx.objectStore(UNSENT_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch (err) { resolve(undefined); }
  });
}
function saveUnsent(file, album) {
  return unsentRequest("readwrite", (s) => s.add({ token: "${event.share_token}", file, album }));
}
function forgetUnsent(id) {
  if (id === undefined) return;
  unsentRequest("readwrite", (s) => s.delete(id));
}
function drawJpeg(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion failed"))), "image/jpeg", quality));
}
function isHeic(file) {
  return /^image\\/hei[cf]$/.test(file.type) || /\\.hei[cf]$/i.test(file.name);
}
async function readImage(file) {
  try { return await createImageBitmap(file); } catch (err) {
    if (!isHeic(file)) throw err;
  }
  const { decodeHeic } = await import("${clientScriptUrl("heic")}");
  return createImageBitmap(await decodeHeic(file));
}
async function prepare(file) {
  const bitmap = await readImage(file);
  try {
    const thumb = await drawJpeg(bitmap, THUMB_SIZE, 0.8);
    const display = await drawJpeg(bitmap, DISPLAY_SIZE, 0.85);
    if (!isHeic(file)) return { original: file, originalName: file.name, thumb, display };
    const original = await drawJpeg(bitmap, Infinity, 0.92);
    return { original, originalName: file.name.replace(/\\.[^.]*$/, "") + ".jpg", thumb, display };
  } finally {
    bitmap.close();
  }
}
const CLOUD_SVG = '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ring" cx="14" cy="14" r="12.5" pathLength="100" stroke-dasharray="0 100"/><g transform="translate(4 4.5) scale(.8)"><path d="M6.5 19a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.7 9.5 4.8 4.8 0 0 1 17.5 19z"/><path class="slash" d="M3 3l18 18"/></g></svg>';
function addUnsent(file, album, id) {
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.album = album;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "local";
  open.setAttribute("aria-label", "View photo " + file.name);
  const img = document.createElement("img");
  img.alt = "";
  const badge = document.createElement("span");
  badge.className = "cloud";
  badge.setAttribute("role", "img");
  badge.innerHTML = CLOUD_SVG;
  const filename = document.createElement("span");
  filename.className = "filename";
  filename.textContent = file.name;
  img.addEventListener("error", () => tile.classList.add("no-preview"));
  img.addEventListener("load", () => tile.classList.remove("no-preview"));
  open.append(img, filename);
  tile.append(open, badge);
  const item = { file, album, id, tile, img, badge, state: "saving", attempts: 0, reason: "", timer: 0, previewUrl: URL.createObjectURL(file), prepared: null };
  img.src = item.previewUrl;
  open.addEventListener("click", () => openUnsent(item));
  unsent.push(item);
  setState(item, "saving");
  grid.prepend(tile);
  if (isHeic(file)) previewHeic(item);
  return item;
}
async function previewHeic(item) {
  try { item.prepared = await prepare(item.file); } catch (err) { return; }
  URL.revokeObjectURL(item.previewUrl);
  item.previewUrl = URL.createObjectURL(item.prepared.original);
  item.img.src = item.previewUrl;
}
function setState(item, state) {
  item.state = state;
  item.tile.dataset.state = state === "failed" ? "failed" : "uploading";
  item.badge.setAttribute("aria-label", state === "failed" ? "Didn't upload" : "Uploading");
}
function setProgress(item, pct) {
  item.badge.querySelector(".ring").setAttribute("stroke-dasharray", pct + " " + (100 - pct));
}
function pump() {
  if (inFlight >= MAX_AT_ONCE || !navigator.onLine) return;
  const item = unsent.find((i) => i.state === "waiting");
  if (!item) return;
  inFlight++;
  setState(item, "uploading");
  upload(item).then(() => { inFlight--; pump(); });
  pump();
}
function permanent(message, final) {
  const err = new Error(message);
  err.permanent = true;
  err.final = Boolean(final);
  return err;
}
async function upload(item) {
  const file = item.file;
  try {
    const cantOpen = "This browser can't open " + file.name + ". Try again from your phone's camera roll.";
    const isOtherFile = file.type !== "" && !file.type.startsWith("image/");
    if (isOtherFile) throw permanent(file.name + " isn't a photo, so it can't be shared.", true);
    if (file.type === "" && !isHeic(file)) throw permanent(cantOpen, true);
    if (file.size > ${PHOTO_MAX_BYTES}) throw permanent(file.name + " is over 25 MB, which is too big to share.", true);
    if (!item.prepared) item.prepared = await prepare(file).catch(() => { throw permanent(cantOpen, true); });
    const prepared = item.prepared;
    const body = new FormData();
    body.append("original", prepared.original, prepared.originalName);
    body.append("album", item.album);
    body.append("thumb", prepared.thumb, "thumb.jpg");
    body.append("display", prepared.display, "display.jpg");
    const saved = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/e/${event.share_token}/photos");
      xhr.upload.onprogress = (p) => {
        if (p.lengthComputable) setProgress(item, Math.round((p.loaded / p.total) * 100));
      };
      xhr.onload = () => {
        if (xhr.status === 201) { resolve(JSON.parse(xhr.responseText)); return; }
        if (xhr.status === 429) {
          const err = new Error((xhr.responseText || "Too many photos.") + " Try again in a while.");
          err.limited = true;
          reject(err);
          return;
        }
        const isTemporary = xhr.status >= 500 || xhr.status === 408;
        reject(isTemporary ? new Error("The server was busy.") : permanent(xhr.responseText || "The server turned it down."));
      };
      xhr.onerror = () => reject(new Error("The connection dropped."));
      xhr.send(body);
    });
    finishUnsent(item, saved);
  } catch (err) {
    item.limited = Boolean(err.limited);
    const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
    if (canRetry) scheduleRetry(item);
    else giveUp(item, err.message, err.final);
  }
}
function scheduleRetry(item) {
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** item.attempts);
  item.attempts++;
  setState(item, "retrying");
  setProgress(item, 0);
  item.timer = setTimeout(() => { setState(item, "waiting"); pump(); }, delay);
}
function giveUp(item, reason, final) {
  item.reason = reason;
  item.final = Boolean(final);
  setState(item, "failed");
  if (item.final) blocked++; else failed++;
  showStatus();
  if (item.limited) item.timer = setTimeout(() => { if (item.state === "failed") retryItem(item); }, LIMIT_RETRY_MS);
  fetch("/e/${event.share_token}/upload-failed", { method: "POST", keepalive: true }).catch(() => {});
  if (currentUnsent === item) showUnsentReason();
}
function dropUnsent(item) {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  forgetUnsent(item.id);
  URL.revokeObjectURL(item.previewUrl);
  if (currentUnsent === item) uploadSheet.close();
}
function finishUnsent(item, saved) {
  finished++;
  dropUnsent(item);
  addPhoto(saved.id, saved.pending, item.tile);
  markChallengeDone(item.album);
  showStatus();
  if (!digestDone) document.getElementById("digest").hidden = false;
}
function retryItem(item) {
  clearTimeout(item.timer);
  failed--;
  item.attempts = 0;
  setProgress(item, 0);
  setState(item, "waiting");
  showStatus();
  pump();
}
let currentUnsent = null;
const unsentReason = document.getElementById("unsent-reason");
const unsentRetry = document.getElementById("unsent-retry");
const unsentRemove = document.getElementById("unsent-remove");
function showUnsentReason() {
  const item = currentUnsent;
  const isFailed = item.state === "failed";
  unsentReason.classList.toggle("failed", isFailed);
  unsentReason.textContent = isFailed ? "Didn't upload. " + item.reason : "Not shared yet. It uploads by itself; it will try again if the connection drops.";
  unsentRetry.hidden = !isFailed || item.final;
  unsentRemove.hidden = !isFailed;
}
function openUnsent(item) {
  currentUnsent = item;
  const sheetImg = document.getElementById("unsent-img");
  sheetImg.hidden = item.tile.classList.contains("no-preview");
  sheetImg.src = item.previewUrl;
  showUnsentReason();
  uploadSheet.showModal();
}
uploadSheet.addEventListener("close", () => { currentUnsent = null; });
unsentRetry.addEventListener("click", () => { const item = currentUnsent; uploadSheet.close(); retryItem(item); });
unsentRemove.addEventListener("click", () => {
  const item = currentUnsent;
  if (item.final) blocked--; else failed--;
  total--;
  dropUnsent(item);
  item.tile.remove();
  updateCount();
  showStatus();
});
window.addEventListener("online", () => {
  for (const item of unsent.filter((i) => i.state === "retrying")) { clearTimeout(item.timer); setState(item, "waiting"); }
  pump();
});
pick.addEventListener("change", (e) => {
  if (finished === total) { total = 0; finished = 0; failed = 0; blocked = 0; }
  const files = [...e.target.files];
  if (files.length && !REDUCED_MOTION.matches) { flash.classList.add("on"); setTimeout(() => flash.classList.remove("on"), 120); }
  total += files.length;
  showStatus();
  const album = uploadAlbum;
  for (const file of files) {
    const item = addUnsent(file, album, undefined);
    saveUnsent(file, album).then((id) => { item.id = id; setState(item, "waiting"); pump(); });
  }
  e.target.value = "";
});
(async () => {
  const stored = (await unsentRequest("readonly", (s) => s.getAll())) || [];
  const mine = stored.filter((entry) => entry.token === "${event.share_token}");
  for (const entry of mine) {
    total++;
    const item = addUnsent(entry.file, entry.album, entry.id);
    setState(item, "waiting");
  }
  if (!mine.length) return;
  showStatus();
  pump();
})();
document.getElementById("upload-close").addEventListener("click", () => uploadSheet.close());
${CHALLENGE_STRIP_SCRIPT}`;
}

export async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = (await actingName(request, env, event)) ?? "";
    const params = new URL(request.url).searchParams;
    const sort = SORTS.find((s) => s === params.get("sort")) ?? "newest";
    const by = params.get("by") ?? "";
    const existing = guestId(request, token);
    const gid = existing ?? crypto.randomUUID();
    const isHost = (await sessionEmail(request, env)) === event.host_email;
    const mine = params.get("mine") === "1";
    const offset = Math.max(0, Math.floor(Number(params.get("offset"))) || 0);
    const reveal = parseReveal(event);
    if (params.get("fragment") === "1") return gridFragment(event, name, isHost, env, gid, isHost || isRevealed(reveal), sort, by, mine, offset);
    const page = await eventPage(event, name, isHost, env, gid, reveal, sort, by, mine);
    if (!existing) page.headers.append("set-cookie", guestIdSetCookie(token, gid));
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
