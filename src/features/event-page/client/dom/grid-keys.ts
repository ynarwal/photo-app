import { isGridKey, tileInDirection } from "../../../../client/_grid-keys";

// Grid keyboard navigation: one tab stop, arrows move by row and column.
export function setUpGridKeys(gridEl: HTMLElement): void {
  let gridStop: HTMLElement | null = null;
  function shownOpenButtons(): HTMLElement[] {
    const figures = [...gridEl.children].filter((f): f is HTMLElement => f.tagName === "FIGURE" && !(f as HTMLElement).hidden);
    return figures.map((f) => f.querySelector<HTMLElement>("button.open")).filter((b): b is HTMLElement => b !== null);
  }
  function syncGridTabStops(): void {
    const tiles = shownOpenButtons();
    if (!gridStop || !tiles.includes(gridStop)) gridStop = tiles[0] ?? null;
    for (const b of gridEl.querySelectorAll<HTMLElement>("button.open, button.like, button.star")) {
      b.tabIndex = b === gridStop ? 0 : -1;
    }
  }
  gridEl.addEventListener("keydown", (e) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>("button.open");
    const hasModifier = e.altKey || e.ctrlKey || e.metaKey;
    if (!from || hasModifier || !isGridKey(e.key)) return;
    e.preventDefault();
    const tiles = shownOpenButtons();
    const rects = tiles.map((t) => t.getBoundingClientRect());
    const target = tileInDirection(rects, { index: tiles.indexOf(from), rect: from.getBoundingClientRect() }, e.key);
    const next = target === null ? undefined : tiles[target];
    next?.focus();
    // Firefox leaves a photo the bar half covers where it is.
    next?.scrollIntoView({ block: "nearest" });
  });
  gridEl.addEventListener("focusin", (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>("button.open");
    if (!tile || tile === gridStop) return;
    gridStop = tile;
    syncGridTabStops();
  });
  new MutationObserver(syncGridTabStops).observe(gridEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  syncGridTabStops();
}
