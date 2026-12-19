import { clientScriptUrl } from "../../core/client-scripts";
import { raw, trusted } from "../../core/html";
import { AppBar, HostMain } from "../../core/host-layout";
import type { OwnedEvent } from "../../core/host-session";
import { Layout, NOINDEX_TAG, SheetHeader } from "../../core/layout";
import { CHEVRON_ICON, FACE_ICON } from "../../icons";

export const FACES_CSS = `
#optin-row { margin-top: var(--space-lg); padding-top: var(--space-md); border-top: 1px solid var(--hairline); color: var(--fg); font: 600 15px/1.25 var(--font); }
#optin-row small { margin-top: var(--space-xs); color: var(--muted); font: 400 13px/1.5 var(--font); opacity: 1; }
#optin-status { margin: var(--space-sm) 0 0; color: var(--muted); font-size: 13px; }
#optin-status:empty { margin: 0; }
`;

const TITLE = "Let guests find photos they’re in";

export function FacesRow({ enabled }: { enabled: boolean }) {
  return (
    <button type="button" class="secondary setting-row" data-sheet="faces-sheet">
      {raw(FACE_ICON)}
      <span class="title">{TITLE}</span>
      <span class="value">{enabled ? "On" : "Off"}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function FacesSheet({ eventId, enabled }: { eventId: number; enabled: boolean }) {
  return (
    <dialog id="faces-sheet" class="sheet" aria-labelledby="faces-sheet-title">
      <SheetHeader>
        <h2 id="faces-sheet-title">{TITLE}</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/faces`} class="faces">
        <label class="switch-row">
          <span>{TITLE}</span>
          <input type="checkbox" role="switch" name="faces" value="1" checked={enabled} />
        </label>
        <p class="note">Guests can take a selfie to find photos they’re in. The matching happens on their phone, and we never store anyone’s face.</p>
        <noscript>
          <button type="submit" class="secondary">
            Save
          </button>
        </noscript>
      </form>
    </dialog>
  );
}

export function OptinSwitch({ token, opted }: { token: string; opted: boolean }) {
  return (
    <>
      <label class="switch-row" id="optin-row" data-token={token}>
        <span>
          Find photos I’m in<small>Your face will be matched in this event’s photos. Optional, and you can turn it off any time.</small>
        </span>
        <input type="checkbox" role="switch" id="optin-switch" checked={opted} />
      </label>
      <p id="optin-status" role="status"></p>
      <script type="module" src={clientScriptUrl("faces")} />
    </>
  );
}

export const FACES_TAB_CSS = `
#found { display: none; }
body.found-open #found { display: block; max-width: calc(var(--photos) + 2 * var(--space-md)); margin: 0 auto; padding: var(--space-md) var(--space-md) var(--space-xl); }
body.found-open :is(#roll, #empty, #empty-mine, #chips, #highlights-note, #new-photos, #digest, #filter-btn, #select-toggle, .welcome) { display: none; }
#found h2 { margin: 0; font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; text-wrap: balance; }
#found p { max-width: 36rem; margin: var(--space-sm) 0 var(--space-md); color: var(--muted); line-height: 1.6; text-wrap: pretty; }
#found #found-progress { color: var(--fg); font-variant-numeric: tabular-nums; }
#found #found-progress:empty { display: none; }
#found-download { margin-bottom: var(--space-md); }
#found-download button { width: auto; margin: 0; }
#found-more { margin-top: var(--space-lg); }
#found-more p { margin-bottom: var(--space-sm); }
#found-more button { width: auto; margin: 0; }
#found .found-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-lg); }
#found .found-actions button { width: auto; margin: 0; }
#found-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin: 0 calc(-1 * var(--space-md)); }
@media (min-width: 600px) { #found-grid { grid-template-columns: repeat(4, 1fr); } }
#found-grid figure { min-width: 0; aspect-ratio: 1; background: var(--line); }
#found-grid figure > :not(button.open) { display: none; }
#selfie-sheet .note { color: var(--muted); font-size: 13px; line-height: 1.5; }
#selfie-status { color: var(--fg); font-weight: 600; }
#selfie-status:empty { display: none; }
`;

export function FacesTab() {
  return (
    <button type="button" class="tab" id="found-tab" aria-pressed="false" aria-controls="found">
      Photos I’m in
    </button>
  );
}

const OPEN_FROM_HASH = trusted('if (location.hash === "#found") document.body.classList.add("found-open");');

// Where the tab isn't shown, nothing the phone kept for this event stays. The database name matches storeName in client/_photos-im-in.ts.
const FORGET_FACES = trusted('try { indexedDB.deleteDatabase("photos-im-in-" + document.currentScript.dataset.event); } catch {}');

export function ForgetFaces({ eventId }: { eventId: number }) {
  return <script data-event={eventId} dangerouslySetInnerHTML={{ __html: FORGET_FACES }} />;
}

export function FacesSection({ token, eventId, opted }: { token: string; eventId: number; opted: boolean }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: OPEN_FROM_HASH }} />
      <section id="found" aria-labelledby="found-title" data-token={token} data-event={eventId} data-opted={String(opted)} data-worker={clientScriptUrl("face-worker")}>
        <h2 id="found-title">Photos I’m in</h2>
        <div id="found-start">
          <p>Take a selfie, and your phone finds the photos you’re in.</p>
          <button type="button" id="found-begin">
            Take a selfie
          </button>
        </div>
        <div id="found-results" hidden>
          <p id="found-progress" role="status"></p>
          <p>Your phone can miss a photo you’re in, or show one you’re not.</p>
          <form id="found-download" method="post" action={`/e/${token}/photos.zip`} hidden>
            <input type="hidden" name="ids" id="found-ids" />
            <button type="submit" id="found-download-button" class="secondary">
              Download
            </button>
          </form>
          <div id="found-grid"></div>
          <p id="found-none" hidden>
            None of the photos look like you.
          </p>
          <div id="found-more" hidden>
            <p>Wear glasses some of the time? Add a second selfie, with or without them, so both looks are found.</p>
            <button type="button" id="found-add" class="secondary">
              Add another selfie
            </button>
          </div>
          <div class="found-actions">
            <button type="button" id="found-again" class="secondary">
              Take a new selfie
            </button>
            <button type="button" id="found-off" class="secondary">
              Turn off
            </button>
          </div>
        </div>
      </section>
      <dialog id="selfie-sheet" class="sheet" aria-labelledby="selfie-sheet-title">
        <SheetHeader>
          <h2 id="selfie-sheet-title">Find photos you’re in</h2>
        </SheetHeader>
        <p>Take a selfie to find your photos. Your phone does the matching. Your selfie isn’t uploaded or shared.</p>
        <p class="note">The first time downloads about 15 MB, plus this event’s photos, so wifi is best.</p>
        <p id="selfie-status" role="status"></p>
        <button type="button" id="selfie-take">
          Take a selfie
        </button>
        <input type="file" id="selfie-input" accept="image/*" capture="user" aria-label="Selfie" hidden />
      </dialog>
      <script type="module" src={clientScriptUrl("photos-im-in")} />
    </>
  );
}

const FACE_TEST_CSS = `
#face-results { margin-top: var(--space-lg); }
#face-numbers { display: grid; grid-template-columns: 1fr auto; gap: var(--space-xs) var(--space-md); margin: 0 0 var(--space-lg); }
#face-numbers dd { margin: 0; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
#match-score { width: 100%; }
.face-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 4px; }
.face-tile { position: relative; min-height: 0; padding: 0; overflow: hidden; aspect-ratio: 1; border: 4px solid transparent; border-radius: 0; background: var(--surface-2); }
.face-tile[aria-pressed="true"] { border-color: var(--live); }
.face-tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
.face-tile span { position: absolute; left: 4px; bottom: 4px; padding: 0 6px; background: var(--photo-ground); color: var(--print-white); font-size: 12px; }
`;

export function FaceTestPage({ event }: { event: OwnedEvent }) {
  return (
    <Layout title={`Face test · ${event.name}`} head={raw(NOINDEX_TAG)} css={FACE_TEST_CSS} bodyClass="host">
      <AppBar title="Face test" back={{ href: `/host/events/${event.id}`, label: event.name }} />
      <HostMain>
        <section id="face-test" data-event={event.id} data-token={event.share_token} data-worker={clientScriptUrl("face-worker")}>
          <p>Take a selfie, and this phone looks for you in every photo of this event. Your selfie and the results stay on this phone. Guests can’t see this page.</p>
          <button type="button" id="take-selfie">
            Take a selfie
          </button>
          <input type="file" id="selfie" accept="image/*" capture="user" aria-label="Selfie" hidden />
          <p id="face-status" role="status"></p>
          <div id="face-results" hidden>
            <dl id="face-numbers"></dl>
            <label for="match-score">
              Match score needed: <span id="match-score-value"></span>
            </label>
            <input type="range" id="match-score" min="0.2" max="0.7" step="0.01" autocomplete="off" />
            <button type="button" id="copy-results" class="secondary">
              Copy results
            </button>
            <h2>Found</h2>
            <div id="face-found" class="face-grid"></div>
            <div id="face-not-found-part" hidden>
              <h2>Not found, closest first</h2>
              <div id="face-not-found" class="face-grid"></div>
            </div>
          </div>
        </section>
      </HostMain>
      <script type="module" src={clientScriptUrl("face-test")} />
    </Layout>
  );
}
