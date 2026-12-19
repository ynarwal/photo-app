// The "Photos I'm in" tab among the event page's tabs: opening it, the #found link, and leaving it for another tab or a new upload.

import { byId } from "../../../../client/dom/find";

const HASH = "#found";

export const tab = byId("found-tab", HTMLButtonElement);
const tabsNav = byId("tabs");

export function isTabOpen(): boolean {
  return document.body.classList.contains("found-open");
}

export function openTab(): void {
  document.body.classList.add("found-open");
  for (const other of tabsNav.querySelectorAll(".tab")) other.setAttribute("aria-pressed", String(other === tab));
  history.replaceState(null, "", `${location.pathname}${location.search}${HASH}`);
}

function closeTab(): void {
  document.body.classList.remove("found-open");
  tab.setAttribute("aria-pressed", "false");
  if (location.hash === HASH) history.replaceState(null, "", location.pathname + location.search);
}

tabsNav.addEventListener("click", (e) => {
  const isOtherTab = e.target instanceof Element && e.target.closest(".tab:not(#found-tab)") !== null;
  if (isOtherTab) closeTab();
});
// A new upload shows in All photos.
document.getElementById("pick")?.addEventListener("change", () => {
  if (isTabOpen()) tabsNav.querySelector<HTMLButtonElement>('.tab[data-album=""]')?.click();
});
