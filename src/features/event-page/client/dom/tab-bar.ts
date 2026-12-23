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

export function scrollTabIntoView(tabs: HTMLElement[], key: string, bar: HTMLElement): void {
  const tab = tabs.find((t) => t.dataset.album === key);
  if (!tab) return;
  const barBox = bar.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.left < barBox.left) bar.scrollLeft -= barBox.left - box.left;
  else if (box.right > barBox.right) bar.scrollLeft += box.right - barBox.right;
}
