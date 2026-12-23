import { SheetHeader } from "../../core/layout";
import type { Setting } from "../../core/setting";
import { PIN_ICON } from "../../icons";

export type LocatedPhotos = { total: number; located: number };

const TITLE = "Save photo locations";
const HINT = "Keep the place each new photo was taken. Guests can’t see a map yet.";

export const LOCATION_NOTICE_CSS = `
.event > main > #location-notice { margin: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)); color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
`;

export function LocationNotice() {
  return <p id="location-notice">This event saves where your photos were taken, if your phone shares it.</p>;
}

export function photoMapSetting(isOn: boolean): Setting {
  return {
    sheet: "photo-map-sheet",
    icon: PIN_ICON,
    title: TITLE,
    hint: HINT,
    value: isOn ? "On" : "Off",
    edit: { in: "more", group: "guests", switches: [{ path: "photo-map", field: "photo_map", title: TITLE, hint: HINT, isOn }] },
  };
}

function locatedLine({ total, located }: LocatedPhotos): string {
  if (total === 0) return "No photos yet.";
  const photos = total === 1 ? "photo" : "photos";
  const have = total === 1 || located === 1 ? "has" : "have";
  return `${located.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${photos} ${have} a location.`;
}

export function PhotoMapSheet({ eventId, enabled, photos }: { eventId: number; enabled: boolean; photos: LocatedPhotos }) {
  return (
    <dialog id="photo-map-sheet" class="sheet" aria-labelledby="photo-map-sheet-title">
      <SheetHeader>
        <h2 id="photo-map-sheet-title">{TITLE}</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/photo-map`} class="photo-map">
        <label class="switch-row">
          <span>{TITLE}</span>
          <input type="checkbox" role="switch" name="photo_map" value="1" checked={enabled} />
        </label>
        <p class="note">Saves where new photos were taken, so they can go on a map. The map isn’t ready yet. Guests see a note while this is on. Photos already added don’t get a location.</p>
        {enabled ? <p class="note">{locatedLine(photos)}</p> : null}
        <noscript>
          <button type="submit" class="secondary">
            Save
          </button>
        </noscript>
      </form>
    </dialog>
  );
}
