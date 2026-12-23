import { find } from "../../../../client/dom/find";
import { showToast } from "../../../../client/dom/toast";
import { readCoverPage } from "../_cover-page";

const NEAR_END_PX = 200;

// Fills the cover sheet with the event's photos, a page at a time, and hands back the one that is tapped, or "" for no cover.
export function setUpCoverPicker(sheet: HTMLDialogElement, { currentCover, choose }: { currentCover(): string; choose(id: string): void }): () => Promise<void> {
  const grid = () => find(sheet, "#cover-grid");
  const photoBase = `/e/${sheet.dataset.shareToken}/photos/`;
  let hasMore = true;
  let isLoading = false;

  function tileFor(id: string): HTMLButtonElement {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "tile";
    tile.dataset.cover = id;
    tile.setAttribute("aria-label", "Use this photo");
    if (id === currentCover()) tile.setAttribute("aria-current", "true");
    const img = document.createElement("img");
    img.src = `${photoBase}${id}/thumb`;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    tile.append(img);
    return tile;
  }

  async function loadCovers(): Promise<void> {
    const loaded = grid().childElementCount;
    if (loaded === 0) hasMore = true;
    if (isLoading || !hasMore) return;
    isLoading = true;
    const res = await fetch(`/host/events/${sheet.dataset.eventId}/cover-photos?offset=${loaded}`).catch(() => null);
    const page = res?.ok ? readCoverPage(await res.json().catch(() => null)) : null;
    isLoading = false;
    if (!page) return showToast("Couldn’t load the photos. Close this and try again.");
    hasMore = page.more;
    grid().append(...page.ids.map(tileFor));
    if (hasMore && grid().scrollHeight <= grid().clientHeight) await loadCovers();
  }

  sheet.addEventListener("click", (e) => {
    const button = e.target instanceof Element && e.target.closest<HTMLElement>("#cover-none, [data-cover]");
    if (button) choose(button.dataset.cover ?? "");
  });
  sheet.addEventListener(
    "scroll",
    () => {
      if (grid().scrollTop + grid().clientHeight >= grid().scrollHeight - NEAR_END_PX) void loadCovers();
    },
    { capture: true },
  );
  return loadCovers;
}
