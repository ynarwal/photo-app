import { isGridKey, tileInDirection } from "../../../../client/_grid-keys";

function tilesIn(grid: HTMLElement): HTMLElement[] {
  return [...grid.querySelectorAll<HTMLElement>(".tile")];
}

// One Tab stop for all the photos: the saved cover, the first photo, or wherever the arrow keys went last.
export function setTabStop(grid: HTMLElement, wanted?: HTMLElement): void {
  const tiles = tilesIn(grid);
  const stop = wanted ?? tiles.find((tile) => tile.getAttribute("aria-current") === "true") ?? tiles[0];
  for (const tile of tiles) tile.tabIndex = tile === stop ? 0 : -1;
}

export function moveWithArrows(sheet: HTMLElement, gridOf: () => HTMLElement): void {
  sheet.addEventListener("keydown", (e) => {
    const from = e.target instanceof Element ? e.target.closest<HTMLElement>(".tile") : null;
    const hasModifier = e.altKey || e.ctrlKey || e.metaKey;
    if (!from || hasModifier || !isGridKey(e.key)) return;
    e.preventDefault();
    const tiles = tilesIn(gridOf());
    const rects = tiles.map((tile) => tile.getBoundingClientRect());
    const index = tileInDirection(rects, { index: tiles.indexOf(from), rect: from.getBoundingClientRect() }, e.key);
    const next = index === null ? undefined : tiles[index];
    if (!next) return;
    setTabStop(gridOf(), next);
    next.focus();
  });
}
