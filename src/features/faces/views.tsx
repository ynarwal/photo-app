import { clientScriptUrl } from "../../core/client-scripts";
import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";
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
