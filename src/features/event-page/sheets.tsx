import { GUEST_NAME_MAX, type EventRow } from "../../core/event";
import { SORT_LABELS, nameHint, sortsFor, type PageProps } from "./page";
import { originFor } from "../../core/site";
import { raw } from "../../core/html";
import { WIFI_SUGGESTED_BYTES, downloadSummary } from "../../core/zip";
import { CLOSE_ICON } from "../../icons";

export function NameForm({ event, value, error, button, autofocus, showPrivacy }: { event: EventRow; value: string; error: string; button: string; autofocus?: boolean; showPrivacy?: boolean }) {
  return (
    <form method="post" action={`/e/${event.share_token}/name`}>
      {error ? <p role="alert">{error}</p> : null}
      <label>
        Your name <input type="text" name="name" value={value} maxlength={GUEST_NAME_MAX} required autocomplete="off" autocapitalize="words" enterkeyhint="done" autofocus={autofocus} />
      </label>
      {showPrivacy ? (
        <p class="join-privacy">
          Only people with this event’s link see your photos.{" "}
          <a href="/privacy" target="_blank" rel="noopener">
            Privacy
          </a>
        </p>
      ) : null}
      <button type="submit">{button}</button>
    </form>
  );
}

// In a new tab, so photos still uploading here carry on.
function CreateEventLink() {
  return (
    <a class="create-event" href="/host/new" target="_blank" rel="noopener">
      Create an event
    </a>
  );
}

function Choice({ name, value, checked, label, count }: { name: string; value: string; checked?: boolean; label: string; count?: number }) {
  return (
    <label class="choice">
      <input type="radio" name={name} value={value} checked={checked} /> {label}
      {count === undefined ? null : <span class="choice-count">{count}</span>}
    </label>
  );
}

function EmailZipForm({ eventId }: { eventId: number }) {
  return (
    <form method="post" action={`/host/events/${eventId}/download-link`} id="email-zip">
      <button type="submit" class="secondary">
        Email me a zip link
      </button>
      <p class="hint" id="email-zip-status" role="status"></p>
    </form>
  );
}

export function Sheets({ p, hasPhotos }: { p: PageProps; hasPhotos: boolean }) {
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
        {name ? <NameForm event={event} value={name} error="" button="Save name" /> : null}
        {p.shareable ? (
          <button type="button" id="invite-someone" class="secondary" data-link={`${originFor(event)}/e/${event.share_token}`} data-name={event.name}>
            Invite someone
          </button>
        ) : null}
        {name ? p.settingsInYourName : null}
        {p.offersNewEvent ? <CreateEventLink /> : null}
      </dialog>
      {p.sheetsAfterYourName}
      <dialog id="download-sheet" class="sheet" aria-labelledby="download-title" data-count={p.download.n}>
        <h2 id="download-title">Download all {p.download.clips === 0 ? "photos" : "photos and videos"}</h2>
        <p class="hint" id="download-summary" aria-live="polite">
          {downloadSummary(p.download.n, p.download.bytes, p.download.clips)}
        </p>
        <p class="hint" id="download-wifi" hidden={p.download.bytes <= WIFI_SUGGESTED_BYTES}>
          That’s a big download. Wi-Fi is best, so it doesn’t use up your mobile data.
        </p>
        <p class="hint" id="download-zip" hidden></p>
        <a id="download-start" class="button" href={`/e/${event.share_token}/photos.zip`} download>
          Download
        </a>
        {isHost ? <EmailZipForm eventId={event.id} /> : null}
        <button type="button" id="download-close" class="secondary">
          Not now
        </button>
      </dialog>
      {p.isHost || p.viewOnly || !p.offersHomeScreen ? null : (
        <dialog id="install-sheet" class="sheet" aria-labelledby="install-title">
          <h2 id="install-title">Keep this event on your phone</h2>
          <ol class="hint">
            <li>
              Tap the Share icon{" "}
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
              </svg>
              .
            </li>
            <li>Choose “Add to Home Screen”.</li>
          </ol>
          <button type="button" id="install-close" class="secondary">
            Not now
          </button>
        </dialog>
      )}
      <dialog id="filter-sheet" class="sheet" aria-labelledby="filter-title">
        <div class="sheet-header">
          <h2 id="filter-title">Filter and sort</h2>
          <button type="button" id="filter-close" class="sheet-close" aria-label="Close">
            {raw(CLOSE_ICON)}
          </button>
        </div>
        <form id="view" method="get">
          <fieldset class="needs-photos" hidden={!hasPhotos}>
            <legend>Sort photos</legend>
            {sortsFor(p.reactions).map((k) => (
              <Choice name="sort" value={k} checked={p.sort === k} label={SORT_LABELS[k]} />
            ))}
          </fieldset>
          <fieldset hidden={!showUploaders}>
            <legend>Photos by</legend>
            <Choice name="by" value="" checked={p.by === ""} label="Everyone" />
            {p.uploaders.map((u) => (
              <Choice name="by" value={u.name} checked={u.name === p.by} label={u.name} count={u.count} />
            ))}
          </fieldset>
        </form>
        {isHost ? (
          <button type="button" id="by-delete" class="secondary" hidden></button>
        ) : null}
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
                Create album
              </button>
            </form>
          </dialog>
          <dialog id="by-delete-sheet" class="sheet" aria-labelledby="by-delete-title">
            <h2 id="by-delete-title"></h2>
            <p class="hint">This can’t be undone.</p>
            <p id="by-delete-error" class="error" role="alert" hidden></p>
            <button type="button" id="by-delete-confirm" class="danger">
              Delete photos
            </button>
            <button type="button" id="by-delete-cancel" class="secondary" autofocus>
              Cancel
            </button>
          </dialog>
          <dialog id="album-delete-sheet"class="sheet" aria-labelledby="album-delete-title">
            <h2 id="album-delete-title">Delete this album?</h2>
            <p class="hint">Its photos stay in All photos.</p>
            <p id="album-delete-error" class="error" role="alert" hidden></p>
            <button type="button" id="album-delete-confirm" class="danger">
              Delete album
            </button>
            <button type="button" id="album-delete-cancel" class="secondary" autofocus>
              Cancel
            </button>
          </dialog>
        </>
      ) : null}
      <dialog id="name-sheet" class="sheet" aria-labelledby="name-title">
        <form id="name-form" method="post" action={`/e/${event.share_token}/name`}>
          <div class="sheet-header">
            <h2 id="name-title">Who’s taking these?</h2>
            <button type="button" id="name-close" class="text">
              Cancel
            </button>
          </div>
          <p class="hint">{nameHint(p.reactions)}</p>
          <p id="name-error" class="error" role="alert" hidden></p>
          <label>
            Your name <input type="text" id="name-input" name="name" maxlength={GUEST_NAME_MAX} required autocomplete="off" autocapitalize="words" enterkeyhint="done" autofocus />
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
