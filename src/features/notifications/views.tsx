import { clientScriptUrl } from "../../core/client-scripts";
import { SheetHeader } from "../../core/layout";
import type { Setting } from "../../core/setting";
import { BELL_ICON } from "../../icons";

const TITLE = "Notify me about new photos";

// Hidden until the script knows what this device can do.
export function notificationsSetting(): Setting {
  return {
    sheet: "notifications-sheet",
    icon: BELL_ICON,
    title: TITLE,
    hint: "Get a message on this device when guests add photos.",
    value: "Off",
    id: "notifications-row",
    isHidden: true,
    edit: { in: "more", group: "event" },
  };
}

export function NotificationsSheet({ eventId }: { eventId: number }) {
  return (
    <>
      <dialog id="notifications-sheet" class="sheet" aria-labelledby="notifications-sheet-title" >
        <SheetHeader>
          <h2 id="notifications-sheet-title">{TITLE}</h2>
        </SheetHeader>
        <p class="note" id="notifications-note" role="status"></p>
        <button type="button" id="notifications-switch" data-route={`/host/events/${eventId}/notifications`} data-for="host">
          Turn on
        </button>
      </dialog>
      <script type="module" src={clientScriptUrl("notifications")} />
    </>
  );
}

export const GUEST_NOTIFICATIONS_CSS = `
#notify-me { margin-top: var(--space-lg); padding-top: var(--space-md); border-top: 1px solid var(--hairline); }
#notify-me h3 { margin: 0; color: var(--fg); font: 600 15px/1.25 var(--font); }
#notify-me p { margin: var(--space-xs) 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
`;

// Hidden until the script knows what this device can do.
export function GuestNotifications({ token }: { token: string }) {
  return (
    <>
      <div id="notify-me" hidden>
        <h3>Tell me when new photos are added</h3>
        <p id="notifications-note" role="status"></p>
        <button type="button" id="notifications-switch" class="secondary" data-route={`/e/${token}/notifications`} data-for="guest">
          Turn on
        </button>
      </div>
      <script type="module" src={clientScriptUrl("notifications")} />
    </>
  );
}
