// The guest page's own behaviour: tabs, sort and filter, albums, select mode, name sheets, new-photo checks and the challenge strip.
// The server puts its settings in #page-config's data-config (JSON) and the markup it needs to build tiles in <template> elements.
// It hands what the viewer needs to window.viewerHost, and talks to the upload module through events on document.
// This module must be listed before the viewer script on the page, so viewerHost exists when the viewer starts.

import { dayLabel, photoAlt } from "../comment-format";
import { whileBusy } from "./_busy";
import { checkDelayMs } from "./_check-delay";
import { mapFewAtATime } from "./_few-at-a-time";
import { showToast } from "./_toast";

type PageConfig = {
  token: string;
  isHost: boolean;
  guest: string;
  ownCount: number;
  sort: string;
  by: string;
  mine: boolean;
  welcomeNote: string;
  canHintShutter: boolean;
  pageSize: number;
  selectionMax: number;
  nameMax: number;
  guestCookie: string;
  guestCookieTtlS: number;
};
type WaitingPhoto = { id: string; name: string; album: string };

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function templateHtml(id: string): string {
  return byId<HTMLTemplateElement>(id).innerHTML;
}

function targetOf(e: Event): Element {
  return e.target as Element;
}

// Fade in only thumbnails that took a while to arrive; cached ones show at once.
function thumbLoaded(img: HTMLImageElement): void {
  const entry = performance.getEntriesByName(img.currentSrc)[0];
  if (entry && entry.duration > 50) img.classList.add("fade");
  img.classList.add("loaded");
}

// A failed thumbnail retries after 3 seconds, then once more when back online; it counts as loaded after that.
function thumbFailed(img: HTMLImageElement): void {
  const tries = Number(img.dataset.r || 0);
  const isGivingUp = tries > 1 || (tries > 0 && navigator.onLine);
  if (isGivingUp) {
    img.classList.add("loaded");
    return;
  }
  const retry = () => {
    img.dataset.r = String(tries + 1);
    img.src = `${img.getAttribute("src")!.split("?")[0]}?r=${tries + 1}`;
  };
  if (tries > 0) addEventListener("online", retry, { once: true });
  else setTimeout(retry, 3000);
}

// Load and error don't bubble, so listen while they travel down to the thumbnail.
function onThumbEvent(e: Event): void {
  const img = e.target;
  const isThumb = img instanceof HTMLImageElement && img.classList.contains("thumb");
  if (!isThumb) return;
  if (e.type === "load") thumbLoaded(img);
  else thumbFailed(img);
}
document.addEventListener("load", onThumbEvent, true);
document.addEventListener("error", onThumbEvent, true);
// Thumbnails that finished before this script ran have already fired their events.
for (const img of document.querySelectorAll<HTMLImageElement>("#grid img.thumb")) {
  if (!img.complete) continue;
  if (img.naturalWidth > 0) img.classList.add("loaded");
  else thumbFailed(img);
}

const config: PageConfig = JSON.parse(byId("page-config").dataset.config!);
const TOKEN = config.token;
const IS_HOST = config.isHost;
const SELECTION_MAX = config.selectionMax;
let GUEST = config.guest;
let SORT = config.sort;
let BY = config.by;
let MINE = config.mine;

const expirySheet = document.getElementById("expiry-sheet") as HTMLDialogElement | null;
if (expirySheet) {
  byId("days-left").addEventListener("click", () => expirySheet.showModal());
  byId("expiry-close").addEventListener("click", () => expirySheet.close());
  byId("expiry-download").addEventListener("click", () => expirySheet.close());
}

const downloadSheet = document.getElementById("download-sheet") as HTMLDialogElement | null;
if (downloadSheet) {
  byId("download-all").addEventListener("click", (e) => {
    // Photos that arrived after the page loaded aren't in the summary; download directly.
    if (downloadSheet.dataset.count === "0") return;
    e.preventDefault();
    downloadSheet.showModal();
  });
  byId("download-close").addEventListener("click", () => downloadSheet.close());
  byId("download-start").addEventListener("click", () => downloadSheet.close());
}

const welcomeCard = document.getElementById("welcome");
if (welcomeCard) {
  const key = "welcome-dismissed-" + TOKEN;
  welcomeCard.hidden = localStorage.getItem(key) === config.welcomeNote;
  byId("welcome-dismiss").addEventListener("click", () => {
    localStorage.setItem(key, config.welcomeNote);
    welcomeCard.hidden = true;
  });
}

const SHUTTER_HINT_MS = 5000;
const shutterHintKey = "shutter-hint-seen-" + TOKEN;
const hasPhotosOnPage = document.querySelector("#grid figure") !== null;
const isHintDue = config.canHintShutter && hasPhotosOnPage && !localStorage.getItem(shutterHintKey);
if (isHintDue) {
  const hint = byId("shutter-hint");
  localStorage.setItem(shutterHintKey, "1");
  hint.textContent = "Tap to add your photos";
  hint.classList.add("shown");
  const hide = () => {
    hint.classList.remove("shown");
    hint.textContent = "";
    clearTimeout(timer);
    removeEventListener("pointerdown", hide, true);
  };
  const timer = setTimeout(hide, SHUTTER_HINT_MS);
  addEventListener("pointerdown", hide, true);
}

const nameFormTemplate = document.createElement("template");
nameFormTemplate.innerHTML = templateHtml("name-form-template");
const meSheet = byId<HTMLDialogElement>("me-sheet");
const meButton = byId("me");
const topBand = byId("top");
function syncBand(): void {
  const collapsed = topBand.classList.contains("compact");
  if (!collapsed && scrollY > 80) topBand.classList.add("compact");
  else if (collapsed && scrollY < 8) topBand.classList.remove("compact");
}
addEventListener("scroll", syncBand, { passive: true });
syncBand();
meButton.addEventListener("click", () => {
  if (!GUEST) {
    askName("What’s your name?", null, meButton);
    return;
  }
  if (!meSheet.querySelector("form")) {
    const form = (nameFormTemplate.content.cloneNode(true) as DocumentFragment).children;
    meSheet.querySelector(".hint")!.after(...form);
  }
  meSheet.querySelector<HTMLInputElement>("input[name=name]")!.value = GUEST;
  meSheet.showModal();
});
byId("me-close").addEventListener("click", () => meSheet.close());

const grid = byId("grid");
// The server doesn't know the guest's time zone, so the time joins the alt text here.
function labelTiles(tiles: Iterable<Element>): void {
  for (const tile of tiles) {
    for (const button of tile.querySelectorAll<HTMLElement>("button.open")) {
      const img = button.querySelector("img");
      if (img) img.alt = photoAlt(button.dataset.name ?? "", Number(button.dataset.at));
    }
  }
}
labelTiles([grid]);

function gridFigures(): HTMLElement[] {
  return [...grid.children].filter((f): f is HTMLElement => f.tagName === "FIGURE");
}

// Full-width day rows, only when the loaded photos span several days and the order is by time.
function renderDays(): void {
  for (const old of grid.querySelectorAll(".day-divider")) old.remove();
  if (SORT !== "newest" && SORT !== "oldest") return;
  const dated = gridFigures().filter((f) => f.querySelector<HTMLElement>("button.open")?.dataset.at);
  const labelOf = (f: HTMLElement) => dayLabel(Number(f.querySelector<HTMLElement>("button.open")!.dataset.at));
  const days = new Set(dated.map(labelOf));
  if (days.size < 2) return;
  let previous = "";
  for (const figure of dated) {
    const label = labelOf(figure);
    if (label === previous) continue;
    previous = label;
    const divider = document.createElement("h2");
    divider.className = "day-divider";
    divider.textContent = label;
    divider.hidden = activeAlbum !== "";
    figure.before(divider);
  }
}
const tabs = [...document.querySelectorAll<HTMLElement>("#tabs .tab[data-album]")];
const filterSheet = byId<HTMLDialogElement>("filter-sheet");
let activeAlbum = "";
// The album whose photos the grid holds, or "" for the whole event.
let gridAlbum = "";
// Photos this page has shown, kept across tab switches so they never count as new.
const seenIds = new Set<string>();
// The newest photo the whole event's grid has shown, where new-photo checks start.
let newestSeen = "";
function rememberGrid(): void {
  for (const b of grid.querySelectorAll<HTMLElement>("button.open")) seenIds.add(b.dataset.id!);
  const isWholeEventByNewest = gridAlbum === "" && SORT === "newest";
  const newest = grid.querySelector<HTMLElement>("figure:not(.uploading) button.open")?.dataset.id;
  if (isWholeEventByNewest && newest) newestSeen = newest;
}
let uploadAlbum = "";
function setUploadAlbum(id: string): void {
  uploadAlbum = id;
  document.body.dataset.uploadAlbum = id;
}
function isPressed(t: HTMLElement): boolean {
  if (t.dataset.album === "mine") return activeAlbum === "" && MINE;
  if (t.dataset.album === "") return activeAlbum === "" && !MINE;
  return t.dataset.album === activeAlbum;
}
function revealPressedTab(): void {
  const tab = tabs.find(isPressed);
  if (!tab) return;
  const bar = tab.parentElement!;
  const barBox = bar.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.left < barBox.left) bar.scrollLeft -= barBox.left - box.left;
  else if (box.right > barBox.right) bar.scrollLeft += box.right - barBox.right;
}
// An album's or Highlights' photos come from the server, so the tab never loads the whole event.
function selectAlbum(id: string): void {
  const known = tabs.some((t) => t.dataset.album === id && id !== "mine") ? id : "";
  if (known === gridAlbum) {
    showAlbum(known);
    return;
  }
  setUploadAlbum(/^[0-9]+$/.test(known) ? known : "");
  setView({}, known);
}
function showAlbum(id: string): void {
  document.getElementById("pre-album")?.remove();
  activeAlbum = id;
  for (const t of tabs) t.setAttribute("aria-pressed", String(isPressed(t)));
  for (const f of gridFigures()) {
    f.hidden = activeAlbum === "starred" ? f.dataset.starred !== "1" : activeAlbum !== "" && f.dataset.album !== activeAlbum;
  }
  for (const d of grid.querySelectorAll<HTMLElement>(".day-divider")) d.hidden = activeAlbum !== "";
  byId("highlights-note").hidden = activeAlbum !== "starred";
  welcomeCard?.classList.toggle("filtered", activeAlbum !== "" || MINE || BY !== "");
  setUploadAlbum(/^[0-9]+$/.test(activeAlbum) ? activeAlbum : "");
  for (const b of document.querySelectorAll<HTMLElement>("#album-rename, #album-delete")) b.hidden = uploadAlbum === "";
  // Other hashes (#guestbook, #photo-…) belong to other scripts, which clear them when done.
  const keptHash = location.hash.startsWith("#album-") ? "" : location.hash;
  const allPhotosUrl = location.pathname + location.search + keptHash;
  history.replaceState(null, "", activeAlbum ? "#album-" + activeAlbum : allPhotosUrl);
  revealPressedTab();
  updateCount();
  showWaiting();
}

// Closing a sheet steps back off its history entry. Closing two in one tick must step back once, not leave the page.
let isLeavingSheetEntry = false;
let onStepBackDone: (() => void)[] = [];
const STEP_BACK_WAIT_MS = 1000;
// A URL written before the step back lands would be undone by it.
function afterSheetStepBack(): Promise<void> {
  const isStepBackDue = history.state?.sheet && document.querySelector("dialog.sheet[open]") === null;
  if (!isLeavingSheetEntry && !isStepBackDue) return Promise.resolve();
  return new Promise((resolve) => {
    onStepBackDone.push(resolve);
    setTimeout(resolve, STEP_BACK_WAIT_MS);
  });
}

function askForTab(url: URL, tab: string): void {
  if (tab === "starred") url.searchParams.set("starred", "1");
  else if (tab) url.searchParams.set("album", tab);
}

let viewRequest = 0;
let viewAbort: AbortController | null = null;
const VIEW_KEY = "view-" + TOKEN;
// Resolves true once the grid shows the new view.
async function setView(changes: Record<string, string>, album = ""): Promise<boolean> {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  url.hash = "";
  const fragmentUrl = new URL(url);
  fragmentUrl.searchParams.set("fragment", "1");
  askForTab(fragmentUrl, album);
  const request = ++viewRequest;
  viewAbort?.abort();
  viewAbort = new AbortController();
  document.body.classList.add("switching");
  const res = await fetch(fragmentUrl, { signal: viewAbort.signal }).catch(() => null);
  if (request !== viewRequest) return false;
  document.body.classList.remove("switching");
  const isLoaded = res !== null && res.ok;
  if (!isLoaded && album) {
    showAlbum(activeAlbum);
    showToast(album === "starred" ? "Couldn’t open Highlights. Try again." : "Couldn’t open the album. Try again.");
    return false;
  }
  if (!isLoaded) {
    location.href = url.href;
    return false;
  }
  const view = document.createElement("template");
  view.innerHTML = await res.text();
  await afterSheetStepBack();
  if (request !== viewRequest) return false;
  rememberGrid();
  gridAlbum = album;
  SORT = url.searchParams.get("sort") || "newest";
  BY = url.searchParams.get("by") || "";
  MINE = url.searchParams.get("mine") === "1";
  history.replaceState(null, "", url);
  localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: SORT, by: BY }));
  const uploading = [...grid.querySelectorAll(".uploading")];
  const newGrid = view.content.getElementById("grid")!;
  serverLoaded = newGrid.children.length;
  const newEnd = view.content.getElementById("grid-end")!;
  unloaded = Number(newEnd.dataset.total) - serverLoaded;
  gridEnd.dataset.highlights = newEnd.dataset.highlights;
  gridEnd.dataset.cursor = newEnd.dataset.cursor;
  const waitingIds = new Set(waitingPhotos.map((p) => p.id));
  for (const b of newGrid.querySelectorAll<HTMLElement>("button.open")) {
    if (waitingIds.has(b.dataset.id!)) b.closest("figure")!.remove();
  }
  labelTiles(newGrid.children);
  grid.replaceChildren(...uploading, ...newGrid.children);
  renderDays();
  byId("chips").replaceWith(view.content.getElementById("chips")!);
  for (const input of document.querySelectorAll<HTMLInputElement>("#view input")) {
    input.checked = input.value === (input.name === "sort" ? SORT : BY);
  }
  if (document.body.classList.contains("selecting")) {
    for (const b of grid.querySelectorAll("button.open")) b.setAttribute("aria-pressed", "false");
    syncSelection();
  }
  syncStarTab();
  showAlbum(album);
  syncByDelete();
  return true;
}

const savedView: { sort?: string; by?: string } = JSON.parse(localStorage.getItem(VIEW_KEY) || "{}");
const urlHasView = ["sort", "by", "mine"].some((k) => new URLSearchParams(location.search).has(k));
const opensAlbum = location.hash.startsWith("#album-");
if (!urlHasView && !opensAlbum && (savedView.sort || savedView.by)) {
  setView({ sort: savedView.sort === "newest" ? "" : (savedView.sort ?? ""), by: savedView.by ?? "" });
}

let serverLoaded = gridFigures().length;
renderDays();
const gridEnd = byId("grid-end");
let unloaded = Number(gridEnd.dataset.total) - serverLoaded;

const byDeleteButton = document.getElementById("by-delete") as HTMLButtonElement | null;
function syncByDelete(): void {
  if (!byDeleteButton) return;
  const n = serverLoaded + unloaded;
  byDeleteButton.hidden = BY === "" || n === 0 || gridAlbum !== "";
  byDeleteButton.textContent = `Delete all ${n} ${n === 1 ? "photo" : "photos"} by ${BY}`;
}
syncByDelete();
let loadingPage: Promise<void> | null = null;
function loadMore(limit?: number): Promise<void> {
  if (unloaded <= 0) return Promise.resolve();
  if (loadingPage) return loadingPage;
  const request = viewRequest;
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.set("fragment", "1");
  askForTab(url, gridAlbum);
  if (limit) url.searchParams.set("limit", String(limit));
  url.searchParams.set("after", gridEnd.dataset.cursor ?? "");
  loadingPage = (async () => {
    const res = await fetch(url).catch(() => null);
    if (!res || !res.ok || request !== viewRequest) return;
    const page = document.createElement("template");
    page.innerHTML = await res.text();
    const tiles = [...page.content.getElementById("grid")!.children] as HTMLElement[];
    const known = new Set([...grid.querySelectorAll<HTMLElement>("button.open")].map((b) => b.dataset.id));
    const fresh = tiles.filter((f) => !known.has(f.querySelector<HTMLElement>("button.open")!.dataset.id));
    const isSelecting = document.body.classList.contains("selecting");
    if (isSelecting) for (const f of fresh) f.querySelector("button.open")!.setAttribute("aria-pressed", "false");
    serverLoaded += tiles.length;
    gridEnd.dataset.cursor = page.content.getElementById("grid-end")!.dataset.cursor;
    unloaded = gridEnd.dataset.cursor === "" ? 0 : Math.max(0, unloaded - tiles.length);
    labelTiles(fresh);
    grid.append(...fresh);
    renderDays();
    updateCount();
  })().finally(() => {
    loadingPage = null;
  });
  return loadingPage;
}
async function loadRest(): Promise<void> {
  while (unloaded > 0) {
    const before = serverLoaded;
    await loadMore();
    if (serverLoaded === before) return;
  }
}
const PAGE_RETRY_MS = [2000, 4000, 8000];
let pageRetries = 0;
let pageRetryTimer = 0;
async function fillFromGridEnd(): Promise<void> {
  const before = serverLoaded;
  await loadMore();
  if (serverLoaded !== before) {
    pageRetries = 0;
    gridEndWatcher.unobserve(gridEnd);
    gridEndWatcher.observe(gridEnd);
    return;
  }
  const canRetry = unloaded > 0 && pageRetries < PAGE_RETRY_MS.length;
  if (!canRetry) return;
  clearTimeout(pageRetryTimer);
  pageRetryTimer = setTimeout(fillFromGridEnd, PAGE_RETRY_MS[pageRetries++]);
}
const gridEndWatcher = new IntersectionObserver(
  (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    clearTimeout(pageRetryTimer);
    pageRetries = 0;
    fillFromGridEnd();
  },
  { rootMargin: "200% 0px" },
);
addEventListener("online", () => {
  if (unloaded <= 0) return;
  clearTimeout(pageRetryTimer);
  pageRetries = 0;
  fillFromGridEnd();
});
gridEndWatcher.observe(gridEnd);

const SCROLL_KEY = "scroll-" + TOKEN;
const SCROLL_SAVE_MS = 200;
let scrollTimer = 0;
history.scrollRestoration = "manual";
function saveScroll(): void {
  sessionStorage.setItem(SCROLL_KEY, String(Math.round(scrollY)));
}
addEventListener("pagehide", saveScroll);
addEventListener(
  "scroll",
  () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(saveScroll, SCROLL_SAVE_MS);
  },
  { passive: true },
);
const MAX_PAGE_SIZE = 600;
async function restoreScroll(): Promise<void> {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const isBack = navigation?.type === "back_forward";
  const saved = Number(sessionStorage.getItem(SCROLL_KEY));
  if (!isBack || !(saved > 0)) return;
  const WATCHER_MARGIN_SCREENS = 2;
  const missingHeight = saved + innerHeight * (1 + WATCHER_MARGIN_SCREENS) - document.documentElement.scrollHeight;
  const tile = grid.querySelector("figure");
  const columns = getComputedStyle(byId("roll")).gridTemplateColumns.split(" ").length;
  const tileHeight = tile?.getBoundingClientRect().height ?? 0;
  if (unloaded > 0 && missingHeight > 0 && tileHeight > 0) {
    const wanted = Math.ceil(missingHeight / tileHeight) * columns;
    await loadMore(Math.min(Math.max(wanted, config.pageSize), MAX_PAGE_SIZE));
  }
  while (unloaded > 0 && document.documentElement.scrollHeight < saved + innerHeight) {
    const before = serverLoaded;
    await loadMore();
    if (serverLoaded === before) break;
  }
  scrollTo(0, saved);
}
restoreScroll();

for (const input of document.querySelectorAll<HTMLInputElement>("#view input")) {
  input.addEventListener("change", () => {
    filterSheet.close();
    setView({ [input.name]: input.value });
  });
}
document.body.addEventListener("click", (e) => {
  const chip = targetOf(e).closest<HTMLElement>("#chips .chip");
  if (chip) setView({ [chip.dataset.clear!]: "" });
});
byId("filter-btn").addEventListener("click", () => filterSheet.showModal());
byId("filter-close").addEventListener("click", () => filterSheet.close());

function onTab(t: HTMLElement): void {
  const wantsMine = t.dataset.album === "mine";
  const isAll = t.dataset.album === "";
  if (wantsMine && !MINE) {
    setView({ mine: "1" });
    return;
  }
  if (isAll && MINE) {
    setView({ mine: "" });
    return;
  }
  selectAlbum(wantsMine ? "" : t.dataset.album!);
}
for (const t of tabs) t.addEventListener("click", () => onTab(t));

function syncStarTab(): void {
  const isPartOfEvent = unloaded > 0 || /^[0-9]+$/.test(gridAlbum);
  const has = grid.querySelector("figure[data-starred]") !== null || (isPartOfEvent && gridEnd.dataset.highlights === "1");
  const tab = tabs.find((t) => t.dataset.album === "starred");
  if (has && !tab) {
    const added = document.createElement("button");
    added.type = "button";
    added.className = "tab";
    added.dataset.album = "starred";
    added.setAttribute("aria-pressed", "false");
    added.textContent = "Highlights";
    added.addEventListener("click", () => onTab(added));
    tabs[1]!.after(added);
    tabs.splice(2, 0, added);
  } else if (!has && tab) {
    if (activeAlbum === "starred") selectAlbum("");
    tab.remove();
    tabs.splice(tabs.indexOf(tab), 1);
  }
}

// Albums
const albumNameSheet = document.getElementById("album-name-sheet") as HTMLDialogElement | null;
const albumNameInput = document.getElementById("album-name-input") as HTMLInputElement | null;
const albumNameError = document.getElementById("album-name-error") as HTMLElement | null;
const albumDeleteSheet = document.getElementById("album-delete-sheet") as HTMLDialogElement | null;
const albumDeleteError = document.getElementById("album-delete-error") as HTMLElement | null;
const albumSheet = document.getElementById("album-sheet") as HTMLDialogElement | null;
let albumNameMode: "new" | "rename" = "new";

function showError(el: HTMLElement, message: string): void {
  el.textContent = message;
  el.hidden = false;
}
async function albumRequest(path: string, name: string): Promise<Response | null> {
  const res = await fetch(`/e/${TOKEN}/albums${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
  if (res.ok) return res;
  showError(albumNameError!, (await res.text()) || "Couldn’t save the album.");
  return null;
}
function openAlbumNameSheet(mode: "new" | "rename", current: string): void {
  albumNameMode = mode;
  byId("album-name-title").textContent = mode === "new" ? "New album" : "Rename album";
  byId("album-name-save").textContent = mode === "new" ? "Create album" : "Rename album";
  albumNameInput!.value = current;
  albumNameError!.hidden = true;
  albumNameSheet!.showModal();
  albumNameInput!.select();
}
function addAlbumTab(id: string, name: string): void {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = "tab";
  tab.dataset.album = id;
  tab.setAttribute("aria-pressed", "false");
  tab.textContent = name;
  tab.addEventListener("click", () => onTab(tab));
  tabs.push(tab);
  byId("tabs").insertBefore(tab, document.getElementById("guestbook-tab"));
  const choice = document.createElement("label");
  choice.className = "choice";
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "upload-album";
  radio.value = id;
  choice.append(radio, " " + name);
  albumSheet!.querySelector("#album-go")!.before(choice);
  selectAlbum(id);
}
function activeTab(): HTMLElement {
  return tabs.find((t) => t.dataset.album === activeAlbum)!;
}
function albumChoice(id: string): HTMLElement {
  return albumSheet!.querySelector(`input[value="${id}"]`)!.parentElement!;
}

document.getElementById("album-new")?.addEventListener("click", () => openAlbumNameSheet("new", ""));
document.getElementById("album-rename")?.addEventListener("click", () => openAlbumNameSheet("rename", activeTab().textContent ?? ""));
document.getElementById("album-name-close")?.addEventListener("click", () => albumNameSheet!.close());
document.getElementById("album-name-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = albumNameInput!.value.trim();
  if (!name) {
    showError(albumNameError!, "Enter an album name.");
    return;
  }
  if (albumNameMode === "rename") {
    if (!(await albumRequest("/" + activeAlbum + "/rename", name))) return;
    activeTab().textContent = name;
    albumChoice(activeAlbum).lastChild!.textContent = " " + name;
    albumNameSheet!.close();
    return;
  }
  const res = await albumRequest("", name);
  if (!res) return;
  albumNameSheet!.close();
  filterSheet.close();
  const created: { id: number } = await res.json();
  addAlbumTab(String(created.id), name);
});
document.getElementById("album-delete")?.addEventListener("click", () => {
  albumDeleteError!.hidden = true;
  albumDeleteSheet!.showModal();
});
document.getElementById("album-delete-cancel")?.addEventListener("click", () => albumDeleteSheet!.close());
document.getElementById("album-delete-confirm")?.addEventListener("click", async (e) => {
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/albums/${activeAlbum}/delete`, { method: "POST" }));
  if (!res.ok) {
    showError(albumDeleteError!, "Couldn’t delete the album.");
    return;
  }
  const id = activeAlbum;
  tabs.splice(tabs.findIndex((t) => t.dataset.album === id), 1)[0]!.remove();
  albumChoice(id).remove();
  albumDeleteSheet!.close();
  await setView({});
});

const byDeleteSheet = document.getElementById("by-delete-sheet") as HTMLDialogElement | null;
byDeleteButton?.addEventListener("click", () => {
  const n = serverLoaded + unloaded;
  byId("by-delete-title").textContent = `Delete all ${n} ${n === 1 ? "photo" : "photos"} by ${BY}?`;
  byId("by-delete-error").hidden = true;
  byDeleteSheet!.showModal();
});
document.getElementById("by-delete-cancel")?.addEventListener("click", () => byDeleteSheet!.close());
document.getElementById("by-delete-confirm")?.addEventListener("click", async (e) => {
  const name = BY;
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/photos/delete-by`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => null));
  if (!res || !res.ok) {
    showError(byId("by-delete-error"), "Couldn’t delete the photos. Try again.");
    return;
  }
  for (const input of document.querySelectorAll<HTMLInputElement>('#view input[name="by"]')) {
    if (input.value === name) input.closest("label")?.remove();
  }
  byDeleteSheet!.close();
  filterSheet.close();
  await setView({ by: "" });
});

// Name pill count
let ownCount = config.ownCount;
function showOwnCount(): void {
  const added = ownCount === 0 ? "" : `, ${ownCount} ${ownCount === 1 ? "photo" : "photos"} added`;
  meButton.setAttribute("aria-label", "Change your name, now " + GUEST + added);
  const badge = byId("me-count");
  badge.textContent = String(ownCount);
  badge.hidden = ownCount === 0;
}

// Photo counter
const counter = byId("counter");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;
let shown = Number(counter.textContent);
let rolling = 0;
function showCounter(n: number): void {
  shown = n;
  counter.textContent = String(n).padStart(3, "0");
  counter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
}
let rollSpanMs = 0;
function setCounter(n: number): void {
  clearInterval(rolling);
  if (rollSpanMs > 0 && !REDUCED_MOTION.matches && n > shown) {
    const stepMs = Math.max(10, rollSpanMs / (n - shown));
    rolling = setInterval(() => {
      showCounter(shown + 1);
      if (shown >= n) clearInterval(rolling);
    }, stepMs);
    return;
  }
  if (REDUCED_MOTION.matches || n <= shown || n - shown > COUNTER_MAX_STEPS) {
    showCounter(n);
    return;
  }
  rolling = setInterval(() => {
    showCounter(shown + 1);
    if (shown >= n) clearInterval(rolling);
  }, COUNTER_STEP_MS);
}
// Kept up to date on add and delete; only rescanned when the view or the loaded tiles change.
let shownCount = 0;
let readyCount = 0;
function updateCount(): void {
  const ready = gridFigures().filter((f) => !f.classList.contains("uploading"));
  readyCount = ready.length;
  shownCount = ready.filter((f) => !f.hidden).length;
  showCount();
}
function showCount(): void {
  const n = shownCount;
  setCounter(n + unloaded);
  byId("empty").hidden = n > 0 || MINE;
  byId("empty-mine").hidden = n > 0 || !MINE;
  const any = readyCount > 0 || MINE || BY !== "";
  for (const el of document.querySelectorAll<HTMLElement>(".needs-photos")) el.hidden = !any;
  byId("filter-btn").hidden = !any && !IS_HOST;
  const hasAlbumTab = !!document.querySelector('#tabs .tab[data-album]:not([data-album=""]):not([data-album="mine"])');
  const hasGuestbookTab = !!document.getElementById("guestbook-tab");
  byId("tabs").hidden = !any && !hasAlbumTab && !hasGuestbookTab;
}

// Tiles
function setLikeLabel(figure: HTMLElement): void {
  const like = figure.querySelector("button.like")!;
  const name = figure.querySelector<HTMLElement>("button.open")!.dataset.name;
  const count = Number(like.querySelector(".n")!.textContent!.replace(/,/g, ""));
  like.setAttribute("aria-label", "Like photo by " + name + ", " + count + (count === 1 ? " like" : " likes"));
}
// Tiles that arrive after the page loaded come from the server's Tile, like every other tile.
const TILE_RETRY_WAITS_MS = [0, 1000, 3000];
async function fetchTiles(ids: string[]): Promise<Map<string, HTMLElement>> {
  const tiles = new Map<string, HTMLElement>();
  if (ids.length === 0) return tiles;
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.set("fragment", "1");
  url.searchParams.set("ids", ids.join(","));
  for (const waitMs of TILE_RETRY_WAITS_MS) {
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    const res = await fetch(url).catch(() => null);
    if (!res || !res.ok) continue;
    const page = document.createElement("template");
    page.innerHTML = await res.text();
    for (const figure of page.content.querySelectorAll<HTMLElement>("#grid > figure")) {
      tiles.set(figure.querySelector<HTMLElement>("button.open")!.dataset.id!, figure);
    }
    return tiles;
  }
  return tiles;
}
function isShown(id: string): boolean {
  return [...grid.querySelectorAll<HTMLElement>("button.open")].some((b) => b.dataset.id === id);
}
// Fits a server-built tile to what this page shows right now: the open tab, the name filter and select mode.
function fitArrivedTile(figure: HTMLElement): void {
  const button = figure.querySelector<HTMLElement>("button.open")!;
  labelTiles([figure]);
  const isOutsideTab = activeAlbum === "starred" ? figure.dataset.starred !== "1" : activeAlbum !== "" && figure.dataset.album !== activeAlbum;
  const isFilteredOut = BY !== "" && BY !== button.dataset.name;
  figure.hidden = isOutsideTab || isFilteredOut;
  if (document.body.classList.contains("selecting")) button.setAttribute("aria-pressed", "false");
  figure.classList.add("arrived");
}
// The upload's local preview stays in the grid until the real tile arrives.
async function addUploadedPhoto(id: string, tile: HTMLElement): Promise<void> {
  const figure = isShown(id) ? undefined : (await fetchTiles([id])).get(id);
  if (!figure || isShown(id)) {
    tile.remove();
    return;
  }
  fitArrivedTile(figure);
  tile.replaceWith(figure);
  renderDays();
  readyCount++;
  if (!figure.hidden) shownCount++;
  showCount();
}
function addWaitingTiles(figures: HTMLElement[]): void {
  for (const figure of figures) fitArrivedTile(figure);
  const fragment = document.createDocumentFragment();
  // Prepending one by one puts the last photo first, so the fragment goes in that order.
  fragment.append(...(SORT === "newest" ? figures.reverse() : figures));
  if (SORT === "newest") grid.prepend(fragment);
  else grid.append(fragment);
  renderDays();
  for (const figure of figures) if (!figure.hidden) shownCount++;
  readyCount += figures.length;
  showCount();
}

// New photos from other guests
let emptyChecks = 0;
let checkTimer: ReturnType<typeof setTimeout> | undefined;
const newPhotosButton = byId("new-photos");
let waitingPhotos: WaitingPhoto[] = [];
let newestChecked = "";
let hasChecked = false;
const HIDDEN_CHECK_MS = 30000;
const BASE_TITLE = document.title;
let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
function showTitleCount(): void {
  const count = waitingPhotos.length;
  document.title = document.hidden && count > 0 ? `(${count}) ${BASE_TITLE}` : BASE_TITLE;
}
function onVisibilityChange(): void {
  clearTimeout(hiddenTimer);
  showTitleCount();
  if (document.hidden) hiddenTimer = setTimeout(() => checkNewPhotos(true), HIDDEN_CHECK_MS);
  else {
    resetCheckDelay();
    checkNewPhotos();
  }
}
async function checkNewPhotos(whileHidden = false): Promise<void> {
  if (MINE || !navigator.onLine || (document.hidden && !whileHidden)) return;
  if (whileHidden) hiddenTimer = setTimeout(() => checkNewPhotos(true), HIDDEN_CHECK_MS);
  const isFirstListing = !hasChecked;
  rememberGrid();
  const anchor = newestChecked !== "" ? newestChecked : newestSeen;
  const query = anchor === "" ? "" : "?after=" + encodeURIComponent(anchor);
  const res = await fetch(`/e/${TOKEN}/slideshow/photos${query}`).catch(() => null);
  if (!res || !res.ok) return;
  rememberGrid();
  const listed: WaitingPhoto[] = ((await res.json()) as { photos: WaitingPhoto[] }).photos;
  hasChecked = true;
  if (listed.length > 0) newestChecked = listed[listed.length - 1]!.id;
  const waitingIds = new Set(isFirstListing ? [] : waitingPhotos.map((p) => p.id));
  const isFullListing = isFirstListing && anchor === "";
  const isWholeEventShown = gridAlbum === "" && unloaded === 0;
  const fresh = isFullListing && !isWholeEventShown ? [] : listed.filter((p) => !seenIds.has(p.id) && !waitingIds.has(p.id) && (BY === "" || p.name === BY));
  waitingPhotos = isFirstListing ? fresh : [...waitingPhotos, ...fresh];
  emptyChecks = fresh.length > 0 ? 0 : emptyChecks + 1;
  showWaiting();
  showTitleCount();
  void prefetchWaitingTiles(fresh);
}
// Fetched while the "new photos" button shows, so a tap adds them at once.
const waitingTiles = new Map<string, HTMLElement>();
async function prefetchWaitingTiles(photos: WaitingPhoto[]): Promise<void> {
  const tiles = await fetchTiles(photos.map((p) => p.id));
  for (const [id, figure] of tiles) waitingTiles.set(id, figure);
}
function showWaiting(): void {
  const inTab = waitingPhotos.filter((p) => activeAlbum === "" || p.album === activeAlbum).length;
  newPhotosButton.hidden = inTab === 0;
  newPhotosButton.textContent = inTab === 1 ? "1 new photo" : inTab + " new photos";
}
newPhotosButton.addEventListener("click", async () => {
  const photos = waitingPhotos;
  waitingPhotos = [];
  newPhotosButton.hidden = true;
  const missing = await fetchTiles(photos.filter((p) => !waitingTiles.has(p.id)).map((p) => p.id));
  const figures: HTMLElement[] = [];
  for (const p of photos) {
    const figure = waitingTiles.get(p.id) ?? missing.get(p.id);
    if (figure && !isShown(p.id)) figures.push(figure);
  }
  waitingTiles.clear();
  addWaitingTiles(figures);
});
function scheduleCheck(): void {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(async () => {
    try {
      await checkNewPhotos();
    } finally {
      scheduleCheck();
    }
  }, checkDelayMs(emptyChecks));
}
function resetCheckDelay(): void {
  const isSlowed = checkDelayMs(emptyChecks) > checkDelayMs(0);
  emptyChecks = 0;
  if (isSlowed) scheduleCheck();
}
scheduleCheck();
document.addEventListener("pointerdown", resetCheckDelay, { passive: true });
document.addEventListener("visibilitychange", onVisibilityChange);

// When the reveal time passes with the page open, other guests' photos fade in tile by tile
const REVEAL_SLACK_MS = 1000;
const REVEAL_FADE_MS = 1000;
const MAX_TIMER_MS = 2 ** 31 - 1;
async function fillGridAtReveal(): Promise<void> {
  const known = new Set([...grid.querySelectorAll<HTMLElement>("button.open")].map((b) => b.dataset.id));
  rollSpanMs = REVEAL_FADE_MS;
  await setView({});
  const fresh = gridFigures().filter((f) => !known.has(f.querySelector<HTMLElement>("button.open")?.dataset.id));
  const delayMs = REVEAL_FADE_MS / Math.max(fresh.length, 1);
  fresh.forEach((f, i) => {
    f.style.setProperty("--reveal-delay", `${Math.round(i * delayMs)}ms`);
    f.classList.add("revealing");
  });
  setTimeout(() => {
    rollSpanMs = 0;
    for (const f of fresh) f.classList.remove("revealing");
  }, REVEAL_FADE_MS * 2);
}
function watchForReveal(): void {
  const time = document.querySelector<HTMLTimeElement>("#reveal time[data-reveal-time]");
  if (!time) return;
  const wait = new Date(time.dateTime).getTime() - Date.now() + REVEAL_SLACK_MS;
  if (wait <= 0) return;
  if (wait > MAX_TIMER_MS) return;
  setTimeout(fillGridAtReveal, wait);
}
watchForReveal();

const LINK_COPIED_MS = 2000;
document.getElementById("invite-someone")?.addEventListener("click", async (e) => {
  const { link, name } = (e.currentTarget as HTMLElement).dataset;
  if (!link) return;
  if (navigator.share) {
    await navigator.share({ title: name, text: name, url: link }).catch(() => {});
    return;
  }
  const isCopied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  if (!isCopied) return;
  meSheet.close();
  showToast("Link copied", LINK_COPIED_MS);
});

// Select mode
const SHARE_MAX = 10;
const SHARE_FETCHES_AT_ONCE = 3;
const selectBar = byId("selectbar");
const selectToggle = byId("select-toggle");
const shareButton = byId<HTMLButtonElement>("selected-share");
const canShareFiles = !!(navigator.canShare && typeof navigator.share === "function" && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }));
const deleteButton = byId<HTMLButtonElement>("selected-delete");
const bulkDeleteSheet = byId<HTMLDialogElement>("bulk-delete-sheet");
function selectedFigures(): HTMLElement[] {
  return [...grid.querySelectorAll<HTMLElement>("figure.selected")];
}
function selectedIds(): string[] {
  return [...grid.querySelectorAll<HTMLElement>("figure.selected button.open")].map((b) => b.dataset.id!);
}
function visibleFigures(): HTMLElement[] {
  return [...grid.querySelectorAll<HTMLElement>("figure")].filter((f) => f.offsetParent !== null && f.querySelector("button.open"));
}
function allVisibleSelected(): boolean {
  const figures = visibleFigures();
  return unloaded === 0 && figures.length > 0 && figures.every((f) => f.classList.contains("selected"));
}
function syncSelection(): void {
  const n = selectedIds().length;
  byId("select-all").textContent = allVisibleSelected() ? "Deselect all" : "Select all";
  byId("selected-count").textContent = n + " selected";
  const downloadButton = byId<HTMLButtonElement>("selected-download");
  const downloadLabel = n === 0 ? "Download" : "Download " + n;
  downloadButton.disabled = n === 0;
  downloadButton.textContent = downloadLabel;
  downloadButton.setAttribute("aria-label", downloadLabel);
  shareButton.hidden = !canShareFiles || n === 0 || n > SHARE_MAX;
  const areAllMine = selectedFigures().every((f) => f.dataset.mine === "1");
  deleteButton.hidden = n === 0 || !(IS_HOST || areAllMine);
}
function setSelecting(on: boolean): void {
  document.body.classList.toggle("selecting", on);
  selectBar.hidden = !on;
  for (const b of grid.querySelectorAll("button.open")) {
    if (on) b.setAttribute("aria-pressed", "false");
    else b.removeAttribute("aria-pressed");
  }
  if (!on) for (const f of grid.querySelectorAll("figure.selected")) f.classList.remove("selected");
  syncSelection();
}
function tooManySelected(): void {
  showToast("You can select up to " + SELECTION_MAX + " photos at a time.");
}
selectToggle.addEventListener("click", () => setSelecting(!document.body.classList.contains("selecting")));
byId("select-cancel").addEventListener("click", () => setSelecting(false));
document.addEventListener("keydown", (e) => {
  const isEscape = e.key === "Escape";
  const isSelecting = document.body.classList.contains("selecting");
  const isOverlayOpen = document.querySelector("dialog[open]") !== null;
  if (isEscape && isSelecting && !isOverlayOpen) setSelecting(false);
});
byId("select-all").addEventListener("click", async () => {
  await loadRest();
  const figures = visibleFigures();
  const chosen = allVisibleSelected() ? [] : figures.slice(0, SELECTION_MAX);
  if (chosen.length < figures.length && chosen.length > 0) tooManySelected();
  for (const f of figures) {
    const isSelected = chosen.includes(f);
    f.classList.toggle("selected", isSelected);
    f.querySelector("button.open")!.setAttribute("aria-pressed", String(isSelected));
  }
  syncSelection();
});
byId("selected-download").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = `/e/${TOKEN}/photos.zip?ids=${selectedIds().join(",")}`;
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
});
deleteButton.addEventListener("click", () => {
  const n = selectedIds().length;
  byId("bulk-delete-title").textContent = `Delete ${n} ${n === 1 ? "photo" : "photos"}? This can’t be undone.`;
  bulkDeleteSheet.showModal();
});
byId("bulk-delete-cancel").addEventListener("click", () => bulkDeleteSheet.close());
byId("bulk-delete-x").addEventListener("click", () => bulkDeleteSheet.close());
bulkDeleteSheet.addEventListener("click", (e) => {
  if (e.target === bulkDeleteSheet) bulkDeleteSheet.close();
});
byId<HTMLButtonElement>("bulk-delete-confirm").addEventListener("click", async (e) => {
  const ids = selectedIds();
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/photos/delete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  }).catch(() => null));
  if (!res || !res.ok) {
    showToast("Couldn’t delete the photos. Try again.");
    return;
  }
  const { deleted } = (await res.json()) as { deleted: string[] };
  for (const f of selectedFigures()) {
    if (!deleted.includes(f.querySelector<HTMLElement>("button.open")!.dataset.id!)) continue;
    f.remove();
    readyCount--;
    if (!f.hidden) shownCount--;
  }
  serverLoaded -= deleted.length;
  bulkDeleteSheet.close();
  setSelecting(false);
  renderDays();
  showCount();
  if (deleted.length < ids.length) showToast("Some photos couldn’t be deleted.");
});
shareButton.addEventListener("click", async () => {
  if (shareButton.disabled) return;
  shareButton.disabled = true;
  shareButton.classList.add("busy");
  shareButton.setAttribute("aria-busy", "true");
  const ids = selectedIds();
  let readyFiles = 0;
  const showProgress = () => {
    shareButton.textContent = `Preparing ${readyFiles} of ${ids.length}`;
  };
  showProgress();
  try {
    const files = await mapFewAtATime(ids, SHARE_FETCHES_AT_ONCE, async (id) => {
      const response = await fetch(`/e/${TOKEN}/photos/${id}/original`);
      if (!response.ok) throw new Error("fetch failed");
      const blob = await response.blob();
      readyFiles++;
      showProgress();
      const saveName = grid.querySelector<HTMLElement>(`button.open[data-id="${id}"]`)?.dataset.saveName;
      return new File([blob], saveName ?? id.slice(0, 8) + "." + (blob.type.split("/")[1] || "jpg"), { type: blob.type });
    });
    await navigator.share({ files });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    showToast("Couldn’t share the photos. Try again.");
  } finally {
    shareButton.textContent = "Share";
    shareButton.disabled = false;
    shareButton.classList.remove("busy");
    shareButton.removeAttribute("aria-busy");
  }
});

// Long-press starts select mode; taps open, like or star a tile.
const LONG_PRESS_MS = 500;
let pressTimer = 0;
let isLongPressed = false;
function cancelPress(): void {
  clearTimeout(pressTimer);
}
grid.addEventListener(
  "touchstart",
  (e) => {
    cancelPress();
    const figure = targetOf(e).closest("figure");
    const isTile = figure !== null && figure.querySelector("button.open") !== null;
    const isFirstFinger = e.touches.length === 1;
    if (!figure || !isTile || !isFirstFinger || document.body.classList.contains("selecting")) return;
    pressTimer = setTimeout(() => {
      isLongPressed = true;
      setSelecting(true);
      figure.classList.add("selected");
      figure.querySelector("button.open")!.setAttribute("aria-pressed", "true");
      syncSelection();
    }, LONG_PRESS_MS);
  },
  { passive: true },
);
grid.addEventListener("touchmove", cancelPress, { passive: true });
grid.addEventListener("touchend", () => {
  cancelPress();
  setTimeout(() => {
    isLongPressed = false;
  }, 400);
});
grid.addEventListener("touchcancel", cancelPress);
grid.addEventListener("contextmenu", (e) => {
  if (targetOf(e).closest("button.open")) e.preventDefault();
});
grid.addEventListener("click", (e) => {
  if (isLongPressed) {
    isLongPressed = false;
    e.preventDefault();
    return;
  }
  const target = targetOf(e);
  if (document.body.classList.contains("selecting")) {
    const figure = target.closest("figure");
    if (!figure) return;
    if (!figure.classList.contains("selected") && selectedIds().length >= SELECTION_MAX) {
      tooManySelected();
      return;
    }
    const isSelected = figure.classList.toggle("selected");
    figure.querySelector("button.open")!.setAttribute("aria-pressed", String(isSelected));
    syncSelection();
    return;
  }
  const star = target.closest("button.star");
  if (star) {
    document.dispatchEvent(new CustomEvent("star-photo", { detail: star.closest("figure") }));
    return;
  }
  const like = target.closest("button.like");
  if (like) {
    document.dispatchEvent(new CustomEvent("like-photo", { detail: like.closest("figure") }));
    return;
  }
  const button = target.closest("button.open");
  if (!button) return;
  document.dispatchEvent(new CustomEvent("open-photo", { detail: button }));
});

window.viewerHost = {
  isHost: IS_HOST,
  token: TOKEN,
  guest: () => GUEST,
  askName,
  showToast,
  unloaded: () => unloaded,
  activeAlbum: () => activeAlbum,
  loadMore,
  setLikeLabel,
  photoDeleted: () => {
    serverLoaded--;
    updateCount();
  },
  starChanged: () => {
    syncStarTab();
    updateCount();
  },
};
selectAlbum(location.hash.startsWith("#album-") ? location.hash.slice("#album-".length) : "");

// Face opt-in, present only when the host turned faces on and the guest has a name
const optinSwitch = document.getElementById("optin-switch") as HTMLInputElement | null;
optinSwitch?.addEventListener("change", async () => {
  const want = optinSwitch.checked;
  const status = byId("optin-status");
  status.textContent = "";
  const res = await fetch(`/e/${TOKEN}/faces`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin: want }) }).catch(() => null);
  if (res && res.ok) return;
  optinSwitch.checked = !want;
  status.textContent = "Couldn’t save your choice. Try again.";
});

// Email digest
let digestDone = false;
const digestForm = byId("digest");
digestForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const note = byId("digest-status");
  const email = byId<HTMLInputElement>("digest-email").value;
  const button = digestForm.querySelector("button")!;
  const res = await whileBusy(button, () => fetch(`/e/${TOKEN}/digest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }));
  if (!res.ok) {
    note.textContent = "Please check the email address and try again.";
    return;
  }
  digestDone = true;
  digestForm.innerHTML = "<p role='status'>Thanks! We’ll email you at most once a day.</p>";
});

// Uploads
document.addEventListener("photo-uploaded", (e) => {
  const { id, tile, album } = (e as CustomEvent<{ id: string; tile: HTMLElement; album: string }>).detail;
  void addUploadedPhoto(id, tile).then(celebrateFirstUpload);
  ownCount++;
  showOwnCount();
  markChallengeDone(album);
  if (!digestDone) byId("digest").hidden = false;
  offerHomeScreen();
});

const installKey = "install-offered-" + TOKEN;
function offerHomeScreen(): void {
  const installSheet = document.getElementById("install-sheet") as HTMLDialogElement | null;
  if (!installSheet || installSheet.open) return;
  const isIPhone = /iPhone/.test(navigator.userAgent);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(navigator.userAgent);
  const isStandalone = (navigator as { standalone?: boolean }).standalone === true;
  if (!isIPhone || isOtherBrowser || isStandalone) return;
  if (localStorage.getItem(installKey)) return;
  localStorage.setItem(installKey, "1");
  installSheet.showModal();
}
document.getElementById("install-close")?.addEventListener("click", () => document.querySelector<HTMLDialogElement>("#install-sheet")!.close());

const FIRST_UPLOAD_MS = 3000;
const firstUploadKey = "first-upload-seen-" + TOKEN;
let firstUploadTimer = 0;
function celebrateFirstUpload(): void {
  if (localStorage.getItem(firstUploadKey)) return;
  localStorage.setItem(firstUploadKey, "1");
  const ready = gridFigures().filter((f) => !f.classList.contains("uploading"));
  const mineCount = ready.filter((f) => (f as HTMLElement).dataset.mine === "1").length;
  const total = ready.length + unloaded;
  const hint = byId("shutter-hint");
  hint.textContent = `You're in the album. ${mineCount} of ${total} ${total === 1 ? "photo" : "photos"}.`;
  hint.classList.add("shown");
  clearTimeout(firstUploadTimer);
  firstUploadTimer = window.setTimeout(() => {
    hint.classList.remove("shown");
    hint.textContent = "";
  }, FIRST_UPLOAD_MS);
}
document.addEventListener("unsent-removed", updateCount);
const pick = byId<HTMLInputElement>("pick");
const shutter = byId("add");
albumSheet?.querySelector("#album-go")!.addEventListener("click", () => {
  setUploadAlbum(albumSheet.querySelector<HTMLInputElement>("input:checked")!.value);
  albumSheet.close();
  pick.click();
});
albumSheet?.querySelector("#album-cancel")!.addEventListener("click", () => albumSheet.close());

const nameSheet = byId<HTMLDialogElement>("name-sheet");
const nameForm = byId<HTMLFormElement>("name-form");
const nameInput = byId<HTMLInputElement>("name-input");
const nameError = byId("name-error");
const hostShare = document.getElementById("host-share-link");
if (hostShare) {
  hostShare.addEventListener("click", async () => {
    const { link, name } = hostShare.dataset;
    if (typeof navigator.share === "function") {
      navigator.share({ title: name, text: name, url: link }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(link!).catch(() => {});
    showToast("Link copied");
  });
  byId("host-show-qr").addEventListener("click", () => byId<HTMLDialogElement>("host-qr-sheet").showModal());
}

// Sheets: swipe down to close, Escape and back button close, focus stays inside
const SWIPE_CLOSE = 60;
for (const sheet of document.querySelectorAll<HTMLDialogElement>("dialog.sheet")) {
  let startY: number | null = null;
  if (!sheet.querySelector(".sheet-header")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "sheet-x";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.addEventListener("click", () => sheet.close());
    sheet.prepend(x);
  }
  // A drag across the sheet also fires a click on the dialog, so check the point is really outside it.
  sheet.addEventListener("click", (e) => {
    if (e.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    const isInsideSheet = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (!isInsideSheet) sheet.close();
  });
  const isScrolledInside = (target: Element): boolean => {
    for (let el: Element | null = target; el && el !== sheet.parentNode; el = el.parentElement) {
      if (el.scrollTop > 0) return true;
    }
    return false;
  };
  const beginDrag = (y: number, target: Element): void => {
    sheet.classList.remove("springing");
    startY = isScrolledInside(target) ? null : y;
  };
  const moveDrag = (y: number): boolean => {
    if (startY === null) return false;
    const dy = y - startY;
    sheet.style.transform = dy > 0 ? "translateY(" + dy + "px)" : "";
    return dy > 0;
  };
  const endDrag = (y: number, isCancelled: boolean): void => {
    if (startY === null) return;
    const dy = y - startY;
    startY = null;
    if (!isCancelled && dy > SWIPE_CLOSE) {
      sheet.style.transform = "";
      sheet.close();
      return;
    }
    sheet.classList.add("springing");
    sheet.style.transform = "";
    setTimeout(() => sheet.classList.remove("springing"), 200);
  };
  // Touch has its own handlers so a drag can stop the sheet from scrolling.
  sheet.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") beginDrag(e.clientY, targetOf(e));
  });
  sheet.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "touch") moveDrag(e.clientY);
  });
  sheet.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") endDrag(e.clientY, false);
  });
  sheet.addEventListener("pointercancel", (e) => {
    if (e.pointerType !== "touch") endDrag(e.clientY, true);
  });
  let lastTouchY = 0;
  sheet.addEventListener(
    "touchstart",
    (e) => {
      lastTouchY = e.touches[0]!.clientY;
      beginDrag(lastTouchY, targetOf(e));
    },
    { passive: true },
  );
  sheet.addEventListener(
    "touchmove",
    (e) => {
      lastTouchY = e.touches[0]!.clientY;
      const isDragging = moveDrag(lastTouchY);
      if (isDragging && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  sheet.addEventListener("touchend", () => endDrag(lastTouchY, false));
  sheet.addEventListener("touchcancel", () => endDrag(lastTouchY, true));
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll<HTMLElement & { disabled?: boolean }>("input, textarea, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0])!.focus();
  });
  const showSheet = sheet.showModal.bind(sheet);
  sheet.showModal = () => {
    if (!history.state?.sheet) history.pushState({ sheet: true }, "");
    showSheet();
  };
  sheet.addEventListener("close", () => {
    const opener = sheet === meSheet ? meButton : sheet === nameSheet ? nameOpener : shutter;
    opener.focus();
    // Wait a tick: another sheet may open right after this one closes.
    setTimeout(() => {
      const isAnySheetOpen = document.querySelector("dialog.sheet[open]") !== null;
      const isOnSheetEntry = history.state?.sheet && !isLeavingSheetEntry;
      if (isAnySheetOpen || !isOnSheetEntry) return;
      isLeavingSheetEntry = true;
      history.back();
    });
  });
}
window.addEventListener("popstate", () => {
  const wasOwnStepBack = isLeavingSheetEntry;
  isLeavingSheetEntry = false;
  for (const resolve of onStepBackDone) resolve();
  onStepBackDone = [];
  const openSheets = document.querySelectorAll<HTMLDialogElement>("dialog.sheet[open]");
  // A sheet opened while our own step back was in flight stays open, with its own entry.
  if (wasOwnStepBack && openSheets.length > 0) {
    history.pushState({ sheet: true }, "");
    return;
  }
  for (const sheet of openSheets) sheet.close();
});

// Asking for the guest's name. The last name used is kept on this device only, to pre-fill the next event.
const NAME_KEY = "guest-name";
function rememberedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
let afterName: (() => void) | null = null;
let nameOpener: HTMLElement = shutter;
function askName(title: string, then: (() => void) | null, opener: HTMLElement = shutter): void {
  afterName = then;
  nameOpener = opener;
  byId("name-title").textContent = title;
  if (!nameInput.value) nameInput.value = rememberedName();
  nameError.hidden = true;
  nameSheet.showModal();
}
byId("name-close").addEventListener("click", () => nameSheet.close());
document.addEventListener("guestbook-need-name", (e) => {
  const then = (e as CustomEvent<() => void>).detail;
  if (GUEST) then();
  else askName("Who’s writing?", then);
});
function startUpload(): void {
  if (GUEST) {
    pick.click();
    return;
  }
  askName("Who’s taking these?", () => pick.click());
}
shutter.addEventListener("click", () => {
  const albumChoices = albumSheet ? [...albumSheet.querySelectorAll("input")] : [];
  if (GUEST && albumSheet && albumChoices.length > 1) {
    for (const r of albumChoices) r.checked = r.value === uploadAlbum;
    albumSheet.showModal();
    return;
  }
  startUpload();
});
nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = nameInput.value.trim();
  const problem = !value ? "Please enter your name." : value.length > config.nameMax ? `Your name must be ${config.nameMax} characters or fewer.` : "";
  nameError.hidden = !problem;
  nameError.textContent = problem;
  if (problem) return;
  document.cookie = `${config.guestCookie}=${encodeURIComponent(value)}; Path=/; Max-Age=${config.guestCookieTtlS}; Secure; SameSite=Lax`;
  GUEST = value;
  try {
    localStorage.setItem(NAME_KEY, value);
  } catch {}
  showOwnCount();
  byId("me-initial").textContent = (new Intl.Segmenter().segment(value)[Symbol.iterator]().next().value?.segment ?? "").toUpperCase();
  byId("me-name").textContent = value;
  nameSheet.close();
  const next = afterName;
  afterName = null;
  next?.();
});

// Challenge strip
for (const button of document.querySelectorAll<HTMLElement>("#challenges .challenge")) {
  button.addEventListener("click", () => {
    selectAlbum(button.dataset.album!);
    startUpload();
  });
}
function markChallengeDone(album: string): void {
  const button = document.querySelector(`#challenges .challenge[data-album="${album}"]`);
  if (!button) return;
  const count = button.querySelector<HTMLElement>(".count")!;
  const photos = Number(count.dataset.count) + 1;
  count.dataset.count = String(photos);
  count.textContent = photos === 1 ? "1 photo" : photos + " photos";
  if (button.classList.contains("done")) return;
  button.classList.add("done");
  byId("challenge-state-" + album).textContent = "Done. Tap to add another photo.";
  const tally = byId("challenges-tally");
  tally.textContent = document.querySelectorAll("#challenges .challenge.done").length + " of " + tally.dataset.total + " done";
}

// Grid keyboard navigation: one tab stop, arrows move by row and column.
const gridEl = byId("grid");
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
