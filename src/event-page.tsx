import { raw } from "hono/html";
import { CAMERA_PLUS_ICON, CHECK_ICON, CLOCK_ICON, CLOSE_ICON, COMMENT_ICON, DELETE_ICON, DOWNLOAD_ICON, FILTER_ICON, PLUS_ICON } from "./icons";
import { sessionEmail } from "./auth";
import { clientScriptUrl } from "./client-scripts";
import { SHARE_ORIGIN, trusted, badRequest, formatEventDate, manifestResponse, notFound, photoCount, qrSvg } from "./html";
import { joinScreen, loadJoinDetails } from "./join";
import { guestHead, parseWrapper, themeColor } from "./wrapper";
import { Layout, renderPage } from "./layout";
import { GUEST_COOKIE, GUEST_COOKIE_TTL_S, GUEST_NAME_MAX, actingName, findEvent, guestId, guestIdSetCookie } from "./access";
import { daysLeft, expirySheet, type EventRow } from "./expiry";
import { Guestbook, GuestbookTab } from "./guestbook-view";
import { CHALLENGE_STRIP_CSS, ChallengeStrip, challengesStatement, type Challenge } from "./challenges";
import { REVEAL_CSS, RevealBand, isRevealed, parseReveal, type Reveal } from "./reveal";

export const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
export const UPLOAD_FAILED_PATH_PATTERN = /^\/e\/([^/]+)\/upload-failed$/;
export const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
export const EVENT_PATH_PATTERN =/^\/e\/([^/]+)(\/name|\/photos)?$/;
export const SELECTION_MAX = 50;
export const COMMENT_MAX = 500;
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

const SYMBOL_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"';
// The paths live once in ICON_SPRITE; every tile and button just points at them.
const HEART = `<svg ${SYMBOL_ATTRS}><use href="#icon-heart"/></svg>`;
const STAR = `<svg ${SYMBOL_ATTRS}><use href="#icon-star"/></svg>`;
const ICON_SPRITE =
  '<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false">' +
  '<symbol id="icon-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4 7.3 4c2 0 3.7 1.1 4.7 2.8C13 5.1 14.7 4 16.7 4 20.3 4 22.2 7.6 21 10.8 19 15.6 12 20 12 20z"/></symbol>' +
  '<symbol id="icon-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></symbol>' +
  "</svg>";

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
  trusted("var e=performance.getEntriesByName(this.currentSrc)[0];if(e&&e.duration>50)this.classList.add('fade');this.classList.add('loaded')");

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

// Static code; the token and note arrive as data attributes, so the script's hash never changes.
const DISMISSED_SCRIPT = trusted(
  `const s = document.currentScript; const seen = (localStorage.getItem("welcome-dismissed-" + s.dataset.token) || "").replace(/\\r\\n?/g, "\\n"); if (seen === s.dataset.note) document.documentElement.classList.add("welcome-dismissed");`,
);

function WelcomeNote({ event, note, filtered }: { event: EventRow; note: string; filtered: boolean }) {
  const lines = note.split(/\r?\n/);
  const isLong = [...note].length > LONG_NOTE_CHARS || lines.length > 4;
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
        <input type="file" id="pick" accept="image/*" multiple hidden data-token={event.share_token} data-max-bytes={PHOTO_MAX_BYTES} data-heic-url={clientScriptUrl("heic")} />
        <button type="button" id="add" aria-label="Add photos" hidden={p.viewOnly}>
          {raw(CAMERA_PLUS_ICON)}
        </button>
      </div>
      <div id="page-config" hidden data-config={JSON.stringify(pageConfig(p))}></div>
      <template id="name-form-template">
        <NameForm event={event} value="" error="" button="Save" />
      </template>
      <template id="check-badge-template">
        <CheckBadge />
      </template>
      <template id="pending-label-template">
        <PendingLabel />
      </template>
      <template id="like-button-template">
        <LikeButton liked={false} count={0} name="" />
      </template>
      {isHost ? (
        <template id="star-button-template">
          <StarButton starred={false} />
        </template>
      ) : null}
      <script type="module" src={clientScriptUrl("guest")} />
      <script type="module" src={clientScriptUrl("viewer")} />
      <script type="module" src={clientScriptUrl("upload")} />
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

function pageConfig(p: PageProps) {
  return {
    token: p.event.share_token,
    isHost: p.isHost,
    guest: p.name,
    sort: p.sort,
    by: p.by,
    mine: p.mine,
    welcomeNote: p.welcome.note ?? "",
    pageSize: PAGE_SIZE,
    selectionMax: SELECTION_MAX,
    nameMax: GUEST_NAME_MAX,
    guestCookie: GUEST_COOKIE,
    guestCookieTtlS: GUEST_COOKIE_TTL_S,
  };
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
