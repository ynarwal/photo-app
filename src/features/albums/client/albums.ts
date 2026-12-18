// The albums view: opening it from its tab, filling it from the server, and showing a card's photos in the grid.
import { byId, find } from "../../../client/dom/find";
import { fromServer } from "../../../client/dom/server-html";
import { askGridFor } from "../../../client/dom/show-view";
import { cardView, viewInAddress, wholeEvent } from "./_card-view";

const HASH = "#albums";
const view = byId("albums");
const shelf = byId("shelf");
const status = byId("albums-status");
const tab = byId("albums-tab", HTMLButtonElement);
const tabs = byId("tabs");
const allPhotosTab = find(tabs, '.tab[data-album=""]');
const pageUrl = () => location.pathname + location.search;

let loading: Promise<void> | null = null;
let shelfHtml = "";
let leftFrom: { card: HTMLElement; scroll: number } | null = null;
let sortBefore: string | null = null;

const isOpen = () => document.body.classList.contains("albums-open");

async function fill(): Promise<void> {
  const res = await fetch(`/e/${view.dataset.token}/albums`).catch(() => null);
  if (!res?.ok) {
    status.textContent = shelf.childElementCount > 0 ? "" : "Couldn’t load the albums. Check your signal, then tap Albums again.";
    return;
  }
  const html = await res.text();
  status.textContent = "";
  if (html === shelfHtml) return;
  shelfHtml = html;
  const isShowingEveryone = shelf.querySelector(".people.all") !== null;
  const page = fromServer(html);
  if (isShowingEveryone) showEveryone(page);
  shelf.replaceChildren(page);
}

function refresh(): Promise<void> {
  loading ??= fill().finally(() => {
    loading = null;
  });
  return loading;
}

function showEveryone(root: ParentNode): void {
  root.querySelector(".people")?.classList.add("all");
  root.querySelector("[data-all-people]")?.remove();
}

function markTab(): void {
  for (const it of tabs.querySelectorAll(".tab")) it.setAttribute("aria-pressed", String(it === tab));
  tab.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function stayOpen(): void {
  history.replaceState(null, "", pageUrl() + HASH);
  markTab();
}

// The grid goes back to the whole event while it is out of sight, so the count in the header and "All photos" are right.
async function showWholeEvent(): Promise<void> {
  const wanted = wholeEvent(sortBefore);
  sortBefore = null;
  await askGridFor(wanted);
  if (isOpen()) stayOpen();
}

function open(): void {
  const isWholeEvent = tabs.querySelector('.tab[aria-pressed="true"]')?.getAttribute("data-album") === "";
  const isFilteredByCard = leftFrom !== null || new URLSearchParams(location.search).has("by");
  document.body.classList.add("albums-open");
  markTab();
  if (shelf.childElementCount === 0) status.textContent = "Loading albums…";
  scrollTo(0, 0);
  refresh();
  if (!isWholeEvent || isFilteredByCard) showWholeEvent();
}

function returnToCard(): void {
  if (!leftFrom) return;
  leftFrom.card.focus({ preventScroll: true });
  scrollTo(0, leftFrom.scroll);
  leftFrom = null;
}

function close(): void {
  document.body.classList.remove("albums-open");
  tab.setAttribute("aria-pressed", "false");
}

async function showCard(card: HTMLElement): Promise<void> {
  const wanted = cardView(card.dataset.show ?? "", card.dataset.ref ?? "");
  const sort = new URLSearchParams(location.search).get("sort") ?? "";
  card.setAttribute("aria-busy", "true");
  history.pushState(null, "", pageUrl());
  const isShown = await askGridFor(wanted);
  card.removeAttribute("aria-busy");
  if (!isOpen()) return;
  if (!isShown) {
    stayOpen();
    return;
  }
  if (wanted.changes.sort) sortBefore = sort;
  leftFrom = { card, scroll: scrollY };
  close();
  tabs.querySelector<HTMLElement>('.tab[aria-pressed="true"]')?.focus({ preventScroll: true });
  scrollTo(0, 0);
}

tab.addEventListener("pointerdown", refresh);
tab.addEventListener("click", () => {
  if (isOpen()) return;
  history.pushState(null, "", pageUrl() + HASH);
  open();
  leftFrom = null;
});
tabs.addEventListener("click", (e) => {
  const isOtherTab = e.target instanceof Element && e.target.closest(".tab:not(#albums-tab)") !== null;
  if (!isOtherTab || !isOpen()) return;
  close();
  if (location.hash === HASH) history.replaceState(null, "", pageUrl());
});
addEventListener("popstate", () => {
  if (location.hash === HASH && !isOpen()) {
    open();
    returnToCard();
  } else if (location.hash !== HASH && isOpen()) {
    close();
    const wanted = viewInAddress(location.search, location.hash);
    if (wanted) askGridFor(wanted);
    else allPhotosTab.setAttribute("aria-pressed", "true");
  }
});
shelf.addEventListener("click", (e) => {
  if (!(e.target instanceof Element)) return;
  const card = e.target.closest<HTMLElement>(".card");
  if (card) showCard(card);
  else if (e.target.closest("[data-new-album]")) document.getElementById("album-new")?.click();
  else if (e.target.closest("[data-all-people]")) showEveryone(shelf);
});
byId("pick", HTMLInputElement).addEventListener("change", () => {
  if (isOpen()) allPhotosTab.click();
});
// The guest page's script marks "All photos" as it starts, so this waits until every script has run.
if (isOpen()) addEventListener("DOMContentLoaded", open);
