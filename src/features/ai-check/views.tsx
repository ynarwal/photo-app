import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import { CHEVRON_ICON, FLAG_ICON } from "../../icons";

const TITLE = "Flag inappropriate photos";

export function FlagPhotosRow({ enabled }: { enabled: boolean }) {
  return (
    <button type="button" class="secondary setting-row" data-sheet="flag-photos-sheet">
      {raw(FLAG_ICON)}
      <span class="about">
        <span class="title">{TITLE}</span>
        <span class="hint">Have AI hide them until you approve them.</span>
      </span>
      <span class="value">{enabled ? "On" : "Off"}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function FlagPhotosSheet({ eventId, enabled }: { eventId: number; enabled: boolean }) {
  return (
    <dialog id="flag-photos-sheet" class="sheet" aria-labelledby="flag-photos-sheet-title">
      <SheetHeader>
        <h2 id="flag-photos-sheet-title">{TITLE}</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/flag-photos`} class="flag-photos">
        <label class="switch-row">
          <span>{TITLE}</span>
          <input type="checkbox" role="switch" name="flag_photos" value="1" checked={enabled} />
        </label>
        <p class="note">AI checks each new photo. Anything that looks inappropriate stays hidden until you approve it. It can make mistakes. For a video, it only sees the still picture shown in the grid.</p>
        <noscript>
          <button type="submit" class="secondary">
            Save
          </button>
        </noscript>
      </form>
    </dialog>
  );
}
