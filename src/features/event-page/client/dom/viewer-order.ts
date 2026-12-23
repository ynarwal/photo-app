import { byId } from "../../../../client/dom/find";
import { shownTile } from "../../../../client/dom/tile-order";

export function placeInGrid(figure: HTMLElement, unloaded: number): { place: number; total: number } {
  const shown = [...byId("grid").children].filter((element) => shownTile(element) !== null);
  return { place: shown.indexOf(figure) + 1, total: shown.length + Math.max(0, unloaded) };
}
