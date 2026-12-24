export function pressTab(tabs: HTMLElement[], key: string): void {
  for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.album === key));
}

export function createHighlightsTab(): HTMLElement {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = "tab";
  tab.dataset.album = "starred";
  tab.setAttribute("aria-pressed", "false");
  tab.textContent = "Highlights";
  return tab;
}

// As wide as the fade at the bar's right end, so the pressed tab stops clear of it.
const FADE_PX = 24;

function scrollTabIntoView(bar: HTMLElement, tab: Element | null): void {
  if (!tab) return;
  const barBox = bar.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const clearRight = barBox.right - FADE_PX;
  if (box.left < barBox.left) bar.scrollLeft -= barBox.left - box.left;
  else if (box.right > clearRight) bar.scrollLeft += box.right - clearRight;
}

// Pressing a tab, showing or hiding one, and the buttons beside the bar all change a size in it.
export function keepPressedTabInView(bar: HTMLElement): void {
  const sizes = new ResizeObserver(() => scrollTabIntoView(bar, bar.querySelector('.tab[aria-pressed="true"]')));
  // The browser leaves a tab that is partly in view where it is. Not on a tap, which would miss a tab that moved.
  bar.addEventListener("focusin", (e) => scrollTabIntoView(bar, e.target instanceof Element ? e.target.closest(".tab:focus-visible") : null));
  const watchTabs = (): void => {
    for (const tab of bar.querySelectorAll(".tab")) sizes.observe(tab);
  };
  sizes.observe(bar);
  watchTabs();
  new MutationObserver(watchTabs).observe(bar, { childList: true });
}
