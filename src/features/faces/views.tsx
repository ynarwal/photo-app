import { clientScriptUrl } from "../../core/client-scripts";
import { raw } from "../../core/html";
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
        <p class="note">Guests can choose to find photos of themselves. Nobody is matched unless they turn it on.</p>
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
