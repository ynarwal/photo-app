import { BACK_ICON, PEN_ICON } from "../../icons";
import { clientScriptUrl } from "../../core/client-scripts";
import { raw, styleText } from "../../core/html";
import type { EventRow } from "../../core/event";

const ADMIN_BAR_CSS = `
body.event #admin-bar .bar-button { position: relative; display: inline-flex; align-items: center; gap: 6px; width: auto; min-height: 36px; margin: 6px 0; padding: 0 14px 0 10px; border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); font: 600 14px/1 var(--font); }
body.event #admin-bar .bar-button::after { content: ""; position: absolute; inset: -5px; }
body.event #admin-bar .bar-button:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; }
body.event #admin-bar .bar-button svg { width: 18px; height: 18px; }
#download-sheet #email-zip { margin: 0; }
#email-zip-status:not(:empty) { margin: var(--space-sm) 0; }
`;

// Only a host gets this bar, its styles and the scripts behind Edit event and the emailed zip link, so a guest's page stays as small as it was.
export function AdminBar({ event }: { event: EventRow }) {
  return (
    <>
      <style>{raw(styleText(ADMIN_BAR_CSS))}</style>
      <nav id="admin-bar" aria-label="Host">
        <a href="/host">
          {raw(BACK_ICON)}
          Your events
        </a>
        <span>Viewing as guest</span>
        <button type="button" id="edit-open" class="bar-button" data-event-id={event.id} data-token={event.share_token}>
          {raw(PEN_ICON)}
          Edit event
        </button>
      </nav>
      <script type="module" src={clientScriptUrl("edit-event")} />
      <script type="module" src={clientScriptUrl("email-zip")} />
    </>
  );
}
