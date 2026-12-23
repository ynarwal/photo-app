type Sibling = "previousElementSibling" | "nextElementSibling";
type Paging = { unloaded(): number; loadMore(): Promise<void> };

export function shownTile(element: Element): HTMLElement | null {
  const isShown = element instanceof HTMLElement && element.tagName === "FIGURE" && !element.hidden;
  return isShown ? element.querySelector<HTMLElement>("button.open") : null;
}

export function neighbour(figure: HTMLElement, key: Sibling): HTMLElement | null {
  for (let sibling = figure[key]; sibling; sibling = sibling[key]) {
    const button = shownTile(sibling);
    if (button) return button;
  }
  return null;
}

export async function loadUntil(isDone: () => boolean, grid: Paging): Promise<void> {
  while (grid.unloaded() > 0) {
    const before = grid.unloaded();
    await grid.loadMore();
    if (isDone() || grid.unloaded() === before) return;
  }
}
