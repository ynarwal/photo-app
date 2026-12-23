import { SheetHeader } from "../../core/layout";
import type { Setting } from "../../core/setting";
import { FLAG_ICON } from "../../icons";

const TITLE = "Flag inappropriate photos";
const HINT = "Have AI hide them until you approve them.";

export function flagPhotosSetting(isOn: boolean): Setting {
  return {
    sheet: "flag-photos-sheet",
    icon: FLAG_ICON,
    title: TITLE,
    hint: HINT,
    value: isOn ? "On" : "Off",
    edit: { in: "more", group: "guests", switches: [{ path: "flag-photos", field: "flag_photos", title: TITLE, hint: HINT, isOn }] },
  };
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
