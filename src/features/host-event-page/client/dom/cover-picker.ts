import { find } from "../../../../client/dom/find";
import { hideToast, showError } from "../../../../client/dom/toast";
import { readCoverPage, type CoverPhoto } from "../_cover-page";
import { moveWithArrows, setTabStop } from "./cover-keys";

const NEAR_END_PX = 200;
const CANT_LOAD = "Couldn’t load the photos. Close this and try again.";

export function setUpCoverPicker(sheet: HTMLDialogElement, { coverField, save }: { coverField(): HTMLInputElement; save(): void }): () => Promise<void> {
  const grid = () => find(sheet, "#cover-grid");
  const photoBase = `/e/${sheet.dataset.shareToken}/photos/`;
  let hasMore = true;
  let isLoading = false;

  function tileFor({ id, name }: CoverPhoto, place: number): HTMLButtonElement {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "tile";
    tile.dataset.cover = id;
    tile.setAttribute("aria-label", `Use photo ${place}, by ${name}`);
    if (id === coverField().value) tile.setAttribute("aria-current", "true");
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
    if (!page) return showError(CANT_LOAD);
    hideToast(CANT_LOAD);
    hasMore = page.more;
    const stop = grid().querySelector<HTMLElement>('.tile[tabindex="0"]') ?? undefined;
    grid().append(...page.photos.map((photo, index) => tileFor(photo, loaded + index + 1)));
    setTabStop(grid(), stop);
    if (hasMore && grid().scrollHeight <= grid().clientHeight) await loadCovers();
  }

  function markSavedCover(): void {
    find(sheet, "#cover-none").hidden = coverField().value === "";
    for (const tile of grid().querySelectorAll<HTMLElement>(".tile")) {
      if (tile.dataset.cover === coverField().value) tile.setAttribute("aria-current", "true");
      else tile.removeAttribute("aria-current");
    }
    setTabStop(grid());
  }

  // The form is read as it is sent, so the field can go straight back to the saved cover until the save has worked.
  function saveCover(id: string): void {
    const field = coverField();
    const saved = field.value;
    field.value = id;
    save();
    field.value = saved;
  }

  moveWithArrows(sheet, grid);
  sheet.addEventListener("click", (e) => {
    const button = e.target instanceof Element && e.target.closest<HTMLElement>("#cover-none, [data-cover]");
    if (button) saveCover(button.dataset.cover ?? "");
  });
  sheet.addEventListener(
    "scroll",
    () => {
      if (grid().scrollTop + grid().clientHeight >= grid().scrollHeight - NEAR_END_PX) void loadCovers();
    },
    { capture: true },
  );
  return () => {
    markSavedCover();
    return loadCovers();
  };
}
