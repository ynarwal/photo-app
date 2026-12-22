import { byId } from "../../../../client/dom/find";
import { photosToStepThrough } from "../_photo-count";

type Sibling = "previousElementSibling" | "nextElementSibling";
type Paging = { unloaded(): number; loadMore(): Promise<void> };

function shownPhoto(element: Element): HTMLElement | null {
  const isShown = element instanceof HTMLElement && element.tagName === "FIGURE" && !element.hidden;
  return isShown ? element.querySelector<HTMLElement>("button.open:not([data-clip])") : null;
}

export function neighbour(figure: HTMLElement, key: Sibling): HTMLElement | null {
  for (let sibling = figure[key]; sibling; sibling = sibling[key]) {
    const button = shownPhoto(sibling);
    if (button) return button;
  }
  return null;
}

// Loads more of the grid until a photo follows this one, since a whole page can be videos.
export async function loadNextPhoto(figure: HTMLElement, grid: Paging): Promise<HTMLElement | null> {
  let next: HTMLElement | null = null;
  while (!next && grid.unloaded() > 0) {
    const before = grid.unloaded();
    await grid.loadMore();
    next = neighbour(figure, "nextElementSibling");
    if (grid.unloaded() === before) break;
  }
  return next;
}

export function placeInGrid(figure: HTMLElement, unloaded: number): { place: number; total: number } {
  const grid = byId("grid");
  const photos = [...grid.children].filter((child) => shownPhoto(child) !== null);
  const total = photosToStepThrough({
    shownPhotos: photos.length,
    unloaded,
    clips: Number(byId("grid-end").dataset.clips ?? 0),
    loadedClips: grid.querySelectorAll("button.open[data-clip]").length,
  });
  return { place: photos.indexOf(figure) + 1, total };
}
