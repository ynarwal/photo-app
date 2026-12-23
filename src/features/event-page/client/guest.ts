// The guest page's own behaviour: tabs, sort and filter, albums, select mode, name sheets, new-photo checks and the challenge strip.
// The server puts its settings in #page-config's data-config (JSON) and the markup it needs to build tiles in <template> elements.
// It hands what the viewer needs to window.viewerHost, and talks to the upload module through events on document.
// This module must be listed before the viewer script on the page, so viewerHost exists when the viewer starts.

import { byId, closest, find } from "../../../client/dom/find";
import { setUpDigest, setUpFirstUploadCelebration, setUpHomeScreenOffer } from "./dom/after-upload";
import { countedMedia } from "../../../core/clip-words";
import { fromServer } from "../../../client/dom/server-html";
import { answerGridRequests } from "../../../client/dom/show-view";
import { createHighlightsTab, pressTab, scrollTabIntoView } from "./dom/tab-bar";
import { tabKey, tabTapMeans } from "./_tabs";
import { setUpAlbumSheets } from "./dom/album-sheets";
import { whileBusy } from "../../../client/dom/busy";
import { setUpBand } from "./dom/band";
import { setUpChallenges } from "./dom/challenges";
import { setUpCoverView } from "./dom/cover-view";
import { checkDelayMs } from "./_check-delay";
import { afterFailedView } from "./_view-answer";
import { viewToRestore } from "./_saved-view";
import { checkAfter, NO_CHECKS_YET, shouldRescheduleOnTap, takeListing, waitingLabel, type WaitingPhoto } from "./_new-photo-check";
import { createCounter } from "./dom/counter";
import { checkViewInputs, fetchView } from "./dom/grid-view";
import { setUpGridKeys } from "./dom/grid-keys";
import { setUpGuestSheets } from "./dom/guest-sheets";
import { setUpPhotoPicker } from "./dom/photo-picker";
import { watchForReveal } from "./dom/reveal-fill";
import { setUpScrollRestore } from "./dom/scroll-restore";
import { setUpSelectMode } from "./dom/select-mode";
import { watchThumbnails } from "./dom/thumbnails";
import { fetchTiles, labelTiles, setLikeLabel } from "./dom/tiles";
import { linkedPhotoId } from "./_photo-link";
import { renderDayHeadings } from "./dom/day-headings";
import { openZipsOutsideApp } from "./dom/home-screen-zip";
import { hideToast, showToast } from "../../../client/dom/toast";
import { readStored, writeStored } from "./_stored";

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

function templateHtml(id: string): string {
  return byId(id, HTMLTemplateElement).innerHTML;
}

function targetOf(e: Event): Element {
  return e.target as Element;
}

watchThumbnails();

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
  document.getElementById("days-left")?.addEventListener("click", () => expirySheet.showModal());
  find(expirySheet, "#expiry-close").addEventListener("click", () => expirySheet.close());
  find(expirySheet, "#expiry-download").addEventListener("click", () => expirySheet.close());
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

setUpCoverView();
openZipsOutsideApp(TOKEN);

const welcomeCard = document.getElementById("welcome");
if (welcomeCard) {
  const key = "welcome-dismissed-" + TOKEN;
  welcomeCard.hidden = readStored(() => localStorage, key) === config.welcomeNote;
  find(welcomeCard, "#welcome-dismiss").addEventListener("click", () => {
    writeStored(() => localStorage, key, config.welcomeNote);
    welcomeCard.hidden = true;
  });
}

const SHUTTER_HINT_MS = 5000;
const shutterHintKey = "shutter-hint-seen-" + TOKEN;
const hasPhotosOnPage = document.querySelector("#grid figure") !== null;
const isOpeningPhoto = linkedPhotoId(location.hash) !== null;
const isHintDue = config.canHintShutter && hasPhotosOnPage && !isOpeningPhoto && !readStored(() => localStorage, shutterHintKey);
if (isHintDue) {
  const hint = byId("shutter-hint");
  writeStored(() => localStorage, shutterHintKey, "1");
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
const meSheet = byId("me-sheet", HTMLDialogElement);
const meButton = byId("me");
setUpBand(byId("top"));
meButton.addEventListener("click", () => {
  if (!GUEST) return askName("What’s your name?", null, meButton);
  if (!meSheet.querySelector("form")) {
    const form = (nameFormTemplate.content.cloneNode(true) as DocumentFragment).children;
    find(meSheet, ".hint").after(...form);
  }
  find(meSheet, "input[name=name]", HTMLInputElement).value = GUEST;
  meSheet.showModal();
});
byId("me-close").addEventListener("click", () => meSheet.close());

const grid = byId("grid");
labelTiles([grid]);

function gridFigures(): HTMLElement[] {
  return [...grid.children].filter((f): f is HTMLElement => f.tagName === "FIGURE");
}

function renderDays(): void {
  renderDayHeadings({ grid, figures: gridFigures(), sort: SORT, isHidden: activeAlbum !== "" });
}
const tabs = [...document.querySelectorAll<HTMLElement>("#tabs .tab[data-album]")];
const filterSheet = byId("filter-sheet", HTMLDialogElement);
let activeAlbum = "";
// The album whose photos the grid holds, or "" for the whole event.
let gridAlbum = "";
// Photos this page has shown, kept across tab switches so they never count as new.
const seenIds = new Set<string>();
const ownUploads = new Set<string>();
function rememberGrid(): void {
  for (const b of grid.querySelectorAll<HTMLElement>("button.open")) seenIds.add(b.dataset.id!);
}
// The newest photo the server sent, where new-photo checks start. The guest's own upload would hide any just before it.
let newestSeen = "";
let hasSeenWholeEvent = false;
function startChecksAtNewest(): void {
  hasSeenWholeEvent ||= gridAlbum === "" && !MINE && BY === "" && unloaded === 0;
  const newest = grid.querySelector<HTMLElement>("figure:not(.uploading) button.open")?.dataset.id;
  if (gridAlbum === "" && SORT === "newest" && newest) newestSeen = newest;
}
let uploadAlbum = "";
function setUploadAlbum(id: string): void {
  uploadAlbum = id;
  document.body.dataset.uploadAlbum = id;
}
const shownTab = () => tabKey(activeAlbum, MINE);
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
  pressTab(tabs, shownTab());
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
  history.replaceState(history.state, "", activeAlbum ? "#album-" + activeAlbum : allPhotosUrl);
  updateCount();
  // After the count, which shows or hides the Select button beside the tabs.
  scrollTabIntoView(tabs, shownTab(), byId("tabs"));
  showWaiting();
}

function askForTab(url: URL, tab: string): void {
  if (tab === "starred") url.searchParams.set("starred", "1");
  else if (tab) url.searchParams.set("album", tab);
}

let viewRequest = 0;
let viewAbort: AbortController | null = null;
let loadingTab: string | null = null;
const VIEW_KEY = "view-" + TOKEN;
// Resolves true once the grid shows the new view.
async function setView(changes: Record<string, string>, album = "", isRemembered = true): Promise<boolean> {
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
  loadingTab = tabKey(album, url.searchParams.get("mine") === "1");
  pressTab(tabs, loadingTab);
  document.body.classList.add("switching");
  const answer = await fetchView(fragmentUrl, viewAbort.signal);
  if (request !== viewRequest) return false;
  loadingTab = null;
  document.body.classList.remove("switching");
  await afterSheetStepBack();
  if (request !== viewRequest) return false;
  if (answer.kind !== "loaded") {
    const failure = afterFailedView(answer.kind, album);
    if (failure.kind === "leave") {
      location.href = url.href;
      return false;
    }
    showAlbum(activeAlbum);
    checkViewInputs(SORT, BY);
    showToast(failure.message);
    return false;
  }
  const view = fromServer(answer.html);
  rememberGrid();
  gridAlbum = album;
  const newEnd = find(view, "#grid-end");
  SORT = newEnd.dataset.sort || "newest";
  BY = url.searchParams.get("by") || "";
  MINE = url.searchParams.get("mine") === "1";
  // Another script's hash, such as #albums, never drops out, even for a moment, so a reload mid-switch keeps its view.
  history.replaceState(history.state, "", url.pathname + url.search + (location.hash.startsWith("#album-") ? "" : location.hash));
  if (isRemembered) writeStored(() => localStorage, VIEW_KEY, JSON.stringify({ sort: SORT, by: BY }));
  const uploading = [...grid.querySelectorAll(".uploading")];
  const newGrid = find(view, "#grid");
  serverLoaded = newGrid.children.length;
  unloaded = Number(newEnd.dataset.total) - serverLoaded;
  gridEnd.dataset.highlights = newEnd.dataset.highlights;
  gridEnd.dataset.clips = newEnd.dataset.clips;
  gridEnd.dataset.cursor = newEnd.dataset.cursor;
  const waitingIds = new Set(checks.waiting.map((p) => p.id));
  for (const b of newGrid.querySelectorAll<HTMLElement>("button.open")) {
    if (waitingIds.has(b.dataset.id!)) closest(b, "figure").remove();
  }
  labelTiles(newGrid.children);
  grid.replaceChildren(...uploading, ...newGrid.children);
  startChecksAtNewest();
  renderDays();
  byId("chips").replaceWith(find(view, "#chips"));
  checkViewInputs(SORT, BY);
  if (document.body.classList.contains("selecting")) {
    for (const b of grid.querySelectorAll("button.open")) b.setAttribute("aria-pressed", "false");
    syncSelection();
  }
  syncStarTab();
  showAlbum(album);
  syncByDelete();
  return true;
}

const savedView = viewToRestore(readStored(() => localStorage, VIEW_KEY), location);
if (savedView) void setView(savedView);

let serverLoaded = gridFigures().length;
renderDays();
const gridEnd = byId("grid-end");
let unloaded = Number(gridEnd.dataset.total) - serverLoaded;
startChecksAtNewest();

const byDeleteButton = document.getElementById("by-delete") as HTMLButtonElement | null;
function mediaInView(): string {
  return countedMedia({ photos: serverLoaded + unloaded - Number(gridEnd.dataset.clips), clips: Number(gridEnd.dataset.clips) });
}
function syncByDelete(): void {
  if (!byDeleteButton) return;
  const n = serverLoaded + unloaded;
  byDeleteButton.hidden = BY === "" || n === 0 || gridAlbum !== "";
  byDeleteButton.textContent = `Delete all ${mediaInView()} by ${BY}`;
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
    const page = fromServer(await res.text());
    const tiles = [...find(page, "#grid").children] as HTMLElement[];
    const known = new Set([...grid.querySelectorAll<HTMLElement>("button.open")].map((b) => b.dataset.id));
    const fresh = tiles.filter((f) => !known.has(find(f, "button.open").dataset.id));
    const isSelecting = document.body.classList.contains("selecting");
    if (isSelecting) for (const f of fresh) find(f, "button.open").setAttribute("aria-pressed", "false");
    serverLoaded += tiles.length;
    gridEnd.dataset.cursor = find(page, "#grid-end").dataset.cursor;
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

setUpScrollRestore({ TOKEN, grid, pageSize: config.pageSize, unloaded: () => unloaded, serverLoaded: () => serverLoaded, loadMore });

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

function stopLoadingView(): void {
  viewRequest++;
  viewAbort?.abort();
  loadingTab = null;
  document.body.classList.remove("switching");
  showAlbum(activeAlbum);
}

function onTab(t: HTMLElement): void {
  const tapped = t.dataset.album ?? "";
  const meaning = tabTapMeans(tapped, { shown: shownTab(), loading: loadingTab });
  if (meaning === "stop-loading") stopLoadingView();
  if (meaning !== "open") return;
  const wantsMine = tapped === "mine";
  const isWholeEvent = wantsMine || tapped === "";
  if (isWholeEvent && wantsMine !== MINE) setView({ mine: wantsMine ? "1" : "" });
  else selectAlbum(wantsMine ? "" : tapped);
}
for (const t of tabs) t.addEventListener("click", () => onTab(t));
answerGridRequests(({ changes, album }) => setView(changes, album, false));

function syncStarTab(): void {
  const isPartOfEvent = unloaded > 0 || /^[0-9]+$/.test(gridAlbum);
  const has = grid.querySelector("figure[data-starred]") !== null || (isPartOfEvent && gridEnd.dataset.highlights === "1");
  const tab = tabs.find((t) => t.dataset.album === "starred");
  if (has && !tab) {
    const added = createHighlightsTab();
    added.addEventListener("click", () => onTab(added));
    (document.getElementById("albums-tab") ?? tabs[1]!).after(added);
    tabs.splice(2, 0, added);
  } else if (!has && tab) {
    if (activeAlbum === "starred") selectAlbum("");
    tab.remove();
    tabs.splice(tabs.indexOf(tab), 1);
  }
}

setUpAlbumSheets({ TOKEN, tabs, activeAlbum: () => activeAlbum, onTab, setView });

function showError(el: HTMLElement, message: string): void {
  el.textContent = message;
  el.hidden = false;
}
const byDeleteSheet = document.getElementById("by-delete-sheet") as HTMLDialogElement | null;
byDeleteButton?.addEventListener("click", () => {
  find(byDeleteSheet!, "#by-delete-title").textContent = `Delete all ${mediaInView()} by ${BY}?`;
  find(byDeleteSheet!, "#by-delete-error").hidden = true;
  byDeleteSheet!.showModal();
});
document.getElementById("by-delete-cancel")?.addEventListener("click", () => byDeleteSheet!.close());
document.getElementById("by-delete-confirm")?.addEventListener("click", async (e) => {
  const name = BY;
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/photos/delete-by`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => null));
  if (!res || !res.ok) {
    showError(find(byDeleteSheet!, "#by-delete-error"), "Couldn’t delete the photos. Try again.");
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

const counter = createCounter(byId("counter"));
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
  counter.set(n + unloaded);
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
function isShown(id: string): boolean {
  return [...grid.querySelectorAll<HTMLElement>("button.open")].some((b) => b.dataset.id === id);
}
// Fits a server-built tile to what this page shows right now: the open tab, the name filter and select mode.
function fitArrivedTile(figure: HTMLElement): void {
  const button = find(figure, "button.open");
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
let checks = NO_CHECKS_YET;
let checkTimer: ReturnType<typeof setTimeout> | undefined;
const newPhotosButton = byId("new-photos");
const HIDDEN_CHECK_MS = 30000;
const BASE_TITLE = document.title;
let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
function showTitleCount(): void {
  const count = checks.waiting.length;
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
  const isFirstListing = !checks.hasChecked;
  rememberGrid();
  const after = checkAfter(checks, newestSeen);
  const query = after === "" ? "" : "?after=" + encodeURIComponent(after);
  const res = await fetch(`/e/${TOKEN}/slideshow/photos${query}`).catch(() => null);
  if (!res || !res.ok) return;
  rememberGrid();
  const { photos, after: sentAfter } = (await res.json()) as { photos: WaitingPhoto[]; after: string };
  const isWholeEventShown = hasSeenWholeEvent || (gridAlbum === "" && unloaded === 0);
  const taken = takeListing(checks, { photos, after, isStartDeleted: sentAfter !== after, isFirstListing, seenIds, ownUploads, isWholeEventShown, by: BY });
  checks = taken.state;
  const fresh = taken.fresh;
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
  const inTab = checks.waiting.filter((p) => activeAlbum === "" || p.album === activeAlbum);
  const label = waitingLabel(inTab);
  newPhotosButton.hidden = inTab.length === 0;
  const isNewsToScreenReaders = newPhotosButton.textContent !== label;
  if (isNewsToScreenReaders) newPhotosButton.textContent = label;
}
newPhotosButton.addEventListener("click", async () => {
  const photos = checks.waiting;
  checks = { ...checks, waiting: [] };
  newPhotosButton.hidden = true;
  scrollTo({ top: 0, behavior: "instant" });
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
  }, checkDelayMs(checks.emptyChecks));
}
function resetCheckDelay(): void {
  const isSlowed = shouldRescheduleOnTap(checks.emptyChecks);
  checks = { ...checks, emptyChecks: 0 };
  if (isSlowed) scheduleCheck();
}
scheduleCheck();
document.addEventListener("pointerdown", resetCheckDelay, { passive: true });
document.addEventListener("visibilitychange", onVisibilityChange);

watchForReveal({ grid, gridFigures, setView, counter });

const LINK_COPIED_MS = 2000;
document.getElementById("invite-someone")?.addEventListener("click", async (e) => {
  const { link, name } = (e.currentTarget as HTMLElement).dataset;
  if (!link || name === undefined) return;
  if (navigator.share) {
    await navigator.share({ title: name, text: name, url: link }).catch(() => {});
    return;
  }
  const isCopied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  if (!isCopied) return;
  meSheet.close();
  showToast("Link copied", LINK_COPIED_MS);
});

const syncSelection = setUpSelectMode({
  grid,
  TOKEN,
  IS_HOST,
  SELECTION_MAX,
  unloaded: () => unloaded,
  loadRest,
  photosDeleted: (removed, count) => {
    for (const f of removed) {
      readyCount--;
      if (!f.hidden) shownCount--;
    }
    serverLoaded -= count;
    renderDays();
    showCount();
  },
});

window.viewerHost = {
  isHost: IS_HOST,
  token: TOKEN,
  guest: () => GUEST,
  askName,
  showToast,
  hideToast,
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

const offerDigest = setUpDigest(TOKEN);

// Uploads
document.addEventListener("photo-uploaded", (e) => {
  const { id, tile, album, stillSending } = (e as CustomEvent<{ id: string; tile: HTMLElement; album: string; stillSending: number }>).detail;
  void addUploadedPhoto(id, tile).then(celebrateFirstUpload);
  ownCount++;
  showOwnCount();
  markChallengeDone(album);
  ownUploads.add(id);
  offerDigest();
  offerHomeScreen(stillSending);
});

const offerHomeScreen = setUpHomeScreenOffer(TOKEN);

const celebrateFirstUpload = setUpFirstUploadCelebration({ TOKEN, gridFigures, unloaded: () => unloaded });
document.addEventListener("unsent-removed", updateCount);
const shutter = byId("add");
const albumSheet = document.getElementById("album-sheet") as HTMLDialogElement | null;
const photoPicker = setUpPhotoPicker({
  pick: byId("pick", HTMLInputElement),
  shutter,
  camera: byId("camera"),
  dropHint: byId("drop-hint"),
  albumSheet,
  hasName: () => Boolean(GUEST),
  askName: (then, opener, submitLabel) => askName("Who’s taking these?", then, opener, submitLabel),
  uploadAlbum: () => uploadAlbum,
  setUploadAlbum,
});

const nameSheet = byId("name-sheet", HTMLDialogElement);
const nameForm = byId("name-form", HTMLFormElement);
const nameInput = byId("name-input", HTMLInputElement);
const nameError = byId("name-error");
const hostShare = document.getElementById("host-share-link");
if (hostShare) {
  hostShare.addEventListener("click", async () => {
    const { link, name } = hostShare.dataset;
    if (link === undefined || name === undefined) return;
    const canShare = typeof navigator.share === "function";
    if (canShare) return navigator.share({ title: name, text: name, url: link }).catch(() => {});
    await navigator.clipboard.writeText(link).catch(() => {});
    showToast("Link copied");
  });
  find(closest(hostShare, "#host-share"), "#host-show-qr").addEventListener("click", () => document.querySelector<HTMLDialogElement>("#host-qr-sheet")?.showModal());
}

function openerOf(sheet: HTMLDialogElement): HTMLElement {
  if (sheet === meSheet) return meButton;
  if (sheet === nameSheet) return nameOpener;
  if (sheet === albumSheet) return photoPicker.uploadButton();
  return shutter;
}
const afterSheetStepBack = setUpGuestSheets(openerOf);

// Asking for the guest's name. The last name used is kept on this device only, to pre-fill the next event.
const NAME_KEY = "guest-name";
function rememberedName(): string {
  return readStored(() => localStorage, NAME_KEY) ?? "";
}
let afterName: (() => void) | null = null;
let nameOpener: HTMLElement = shutter;
function askName(title: string, then: (() => void) | null, opener: HTMLElement = shutter, submitLabel = "Save"): void {
  afterName = then;
  nameOpener = opener;
  byId("name-title").textContent = title;
  find(nameForm, 'button[type="submit"]').textContent = submitLabel;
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
nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = nameInput.value.trim();
  const problem = !value ? "Please enter your name." : value.length > config.nameMax ? `Your name must be ${config.nameMax} characters or fewer.` : "";
  nameError.hidden = !problem;
  nameError.textContent = problem;
  if (problem) return;
  document.cookie = `${config.guestCookie}=${encodeURIComponent(value)}; Path=/; Max-Age=${config.guestCookieTtlS}; Secure; SameSite=Lax`;
  GUEST = value;
  writeStored(() => localStorage, NAME_KEY, value);
  showOwnCount();
  byId("me-initial").textContent = (new Intl.Segmenter().segment(value)[Symbol.iterator]().next().value?.segment ?? "").toUpperCase();
  byId("me-name").textContent = value;
  nameSheet.close();
  const next = afterName;
  afterName = null;
  next?.();
  document.dispatchEvent(new Event("guest-named"));
});

const markChallengeDone = setUpChallenges({ selectAlbum, startUpload: (album) => photoPicker.startUpload("gallery", album) });

setUpGridKeys(grid);
