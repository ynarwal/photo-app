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
  function tileInDirection(tiles: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
    const index = tiles.indexOf(from);
    if (key === "ArrowRight") return tiles[index + 1];
    if (key === "ArrowLeft") return tiles[index - 1];
    if (key === "Home") return tiles[0];
    if (key === "End") return tiles[tiles.length - 1];
    const rect = from.getBoundingClientRect();
    const direction = key === "ArrowDown" ? 1 : -1;
    const rowGap = (t: HTMLElement) => (t.getBoundingClientRect().top - rect.top) * direction;
    const others = tiles.filter((t) => rowGap(t) > 1);
    if (others.length === 0) return undefined;
    const nearestGap = Math.min(...others.map(rowGap));
    const row = others.filter((t) => rowGap(t) - nearestGap < 1);
    const distance = (t: HTMLElement) => Math.abs(t.getBoundingClientRect().left - rect.left);
    return row.sort((a, b) => distance(a) - distance(b))[0];
  }
  const GRID_KEYS = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
  gridEl.addEventListener("keydown", (e) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>("button.open");
    const hasModifier = e.altKey || e.ctrlKey || e.metaKey;
    if (!from || hasModifier || !GRID_KEYS.includes(e.key)) return;
    e.preventDefault();
    tileInDirection(shownOpenButtons(), from, e.key)?.focus();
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
