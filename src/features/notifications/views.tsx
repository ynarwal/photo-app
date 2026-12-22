import { clientScriptUrl } from "../../core/client-scripts";
import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import { BELL_ICON, CHEVRON_ICON } from "../../icons";

const TITLE = "Notify me about new photos";

// Hidden until the script knows what this device can do.
export function NotificationsRow() {
  return (
    <button type="button" class="secondary setting-row" data-sheet="notifications-sheet" id="notifications-row" hidden>
      {raw(BELL_ICON)}
      <span class="title">{TITLE}</span>
      <span class="value">Off</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function NotificationsSheet({ eventId }: { eventId: number }) {
  return (
    <>
      <dialog id="notifications-sheet" class="sheet" aria-labelledby="notifications-sheet-title" data-event-id={String(eventId)}>
        <SheetHeader>
          <h2 id="notifications-sheet-title">{TITLE}</h2>
        </SheetHeader>
        <p class="note" id="notifications-note" role="status"></p>
        <button type="button" id="notifications-switch">
          Turn on
        </button>
      </dialog>
      <script type="module" src={clientScriptUrl("notifications")} />
    </>
  );
}
