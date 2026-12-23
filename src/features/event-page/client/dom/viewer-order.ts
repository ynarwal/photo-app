import { byId } from "../../../../client/dom/find";
import { shownTile } from "../../../../client/dom/tile-order";
import { photosToStepThrough } from "../_photo-count";

function isShownPhoto(element: Element): boolean {
  const tile = shownTile(element);
  return tile !== null && tile.dataset.clip === undefined;
}

export function placeInGrid(figure: HTMLElement, unloaded: number): { place: number; total: number } {
  const grid = byId("grid");
  const photos = [...grid.children].filter(isShownPhoto);
  const total = photosToStepThrough({
    shownPhotos: photos.length,
    unloaded,
    clips: Number(byId("grid-end").dataset.clips ?? 0),
    loadedClips: grid.querySelectorAll("button.open[data-clip]").length,
  });
  return { place: photos.indexOf(figure) + 1, total };
}
