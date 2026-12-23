import type { EventRow } from "../../core/event";
import { Chips } from "./header";
import type { GridView, PageMeta, PhotoRow } from "./page";
import { Tile } from "./tile";

type GridFragmentProps = { event: EventRow; view: GridView; photos: PhotoRow[]; meta: PageMeta; cursor: string; isHost: boolean; hasLikes: boolean };

// The chips and one page of tiles for a view, for the page to swap in or append to without a reload.
export function GridFragment({ event, view, photos, meta, cursor, isHost, hasLikes }: GridFragmentProps) {
  return (
    <>
      <Chips sort={view.sort} by={view.by} />
      <div id="grid">
        {photos.map((photo, index) => (
          <Tile event={event} photo={photo} isHost={isHost} hasLikes={hasLikes} index={index} />
        ))}
      </div>
      <div id="grid-end" data-sort={view.sort} data-total={meta.total} data-highlights={meta.highlights === 1 ? "1" : "0"} data-clips={meta.clips} data-cursor={cursor}></div>
    </>
  );
}
