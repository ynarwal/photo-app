import type { Child } from "hono/jsx";
import { BACK_ICON, DOWNLOAD_ICON, FILTER_ICON, PERSON_ICON } from "../../icons";
import { SORT_LABELS, type PageProps, type Sort } from "./page";
import { trusted, photoCount, raw } from "../../core/html";
import type { EventRow } from "../../core/event";
import { themeFileUrl } from "../../core/theme";
import { daysLeft } from "../expiry";

function counterDigits(n: number): string {
  return String(n).padStart(3, "0");
}

export function PreviewBar({ event }: { event: EventRow }) {
  return (
    <nav id="admin-bar" aria-label="Guest preview">
      <a href={`/host/events/${event.id}`}>
        {raw(BACK_ICON)}
        Back to event
      </a>
      <span>Guest preview</span>
    </nav>
  );
}

export function AdminBar({ event }: { event: EventRow }) {
  return (
    <nav id="admin-bar" aria-label="Host">
      <a href="/host">
        {raw(BACK_ICON)}
        Your events
      </a>
      <span>Viewing as guest</span>
      <a href={`/host/events/${event.id}`}>Event settings</a>
    </nav>
  );
}

const LONG_NAME_LENGTH = 60;

// Styled as the host's logo in the band, by the logo feature's BAND_LOGO_CSS.
export function CompanyLogo({ shareToken, logo }: { shareToken: string; logo: string }) {
  return <img class="band-logo" src={themeFileUrl(shareToken, logo)} alt="" />;
}

type BandProps = { event: EventRow; coverId: string | null; logos: Child[]; eventDate: string; count: number; ownCount: number; isHost: boolean; name: string; hasPhotos: boolean };

export function Band({ event, coverId, logos, eventDate, count, ownCount, isHost, name, hasPhotos }: BandProps) {
  const left = daysLeft(event.expires_at);
  const classes = [coverId ? "has-cover" : "", logos.length > 0 ? "has-logo" : ""].filter(Boolean).join(" ");
  return (
    <header id="top" class={classes || undefined}>
      {coverId ? (
        <button type="button" id="cover-open" aria-haspopup="dialog" aria-label="Open the cover photo">
          <img src={`/e/${event.share_token}/photos/${coverId}/thumb`} alt="" />
        </button>
      ) : null}
      {logos}
      <h1 class={event.name.length > LONG_NAME_LENGTH ? "long" : undefined}>{event.name}</h1>
      <span class="live-dot" aria-hidden="true"></span>
      <span id="counter" role="img" aria-label={photoCount(count)}>
        {counterDigits(count)}
      </span>
      <span class="count-word" aria-hidden="true">{count === 1 ? "photo" : "photos"}</span>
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
          <span class="action-icon" id="me-initial" aria-hidden="true">{name ? initial(name) : raw(PERSON_ICON)}</span>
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

export function WelcomeNote({ event, note, signature, filtered }: { event: EventRow; note: string; signature: string | null; filtered: boolean }) {
  const lines = note.split(/\r?\n/);
  const isLong = [...note].length > LONG_NOTE_CHARS || lines.length > 4;
  const classes = ["welcome", isLong ? "long" : "", filtered ? "filtered" : ""];
  return (
    <>
      <article class={classes.filter(Boolean).join(" ")} id="welcome" aria-labelledby="welcome-from">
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

export function Toolbar({ p, hasPhotos }: { p: PageProps; hasPhotos: boolean }) {
  const hasHighlights = p.hasHighlights;
  const showFilter = hasPhotos || p.isHost;
  return (
    <>
      <div id="toolbar">
        <nav id="tabs" aria-label="Photos" hidden={!hasPhotos && p.albums.length === 0 && p.tabs.length === 0}>
          <button type="button" class="tab" data-album="" aria-pressed="true">
            All photos
          </button>
          {p.viewOnly ? null : (
            <button type="button" class="tab needs-photos" data-album="mine" aria-pressed="false" hidden={!hasPhotos}>
              Mine
            </button>
          )}
          {p.tabsAfterMine}
          {p.tabs}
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
