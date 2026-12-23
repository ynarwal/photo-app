import type { Child } from "hono/jsx";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";

export function CoverSheet({ event, children }: { event: OwnedEvent; children?: Child }) {
  return (
    <dialog id="cover-sheet" class="sheet" aria-labelledby="cover-title" data-event-id={event.id} data-share-token={event.share_token}>
      <SheetHeader>
        <h2 id="cover-title">Cover photo</h2>
      </SheetHeader>
      {children}
      <button type="button" class="secondary" id="cover-none">
        No cover
      </button>
      <div class="cover-grid" id="cover-grid"></div>
    </dialog>
  );
}
