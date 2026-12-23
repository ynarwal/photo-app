// The reels view: every clip the guest may see, one to a screen, swiped up and down. A sideways swipe goes to the clip's neighbour in the grid.
//   "open-clip"  (in)  on document, a clip's tile was tapped, or swiped to from a photo; detail is the tile's button
//   "open-photo" (out) on document, the guest swiped to a photo, for the photo viewer to open
import { byId } from "../../../client/dom/find";
import { isStopped, keyMeans, startsByItself, tapMeans } from "./_playback";
import { listOf, onlyReel, pageToLoad, parseReelPage, placeOf, reelAt, withChanges, withoutReel, withPage, type Reel, type ReelList, type ReelPage } from "./_reel-list";
import { setUpActions } from "./dom/actions";
import { setUpComments } from "./dom/comments";
import { announce, showPhase, showProgress, showReel, showSound, showSteps } from "./dom/controls";
import { createPlayers } from "./dom/players";
import { setUpSave } from "./dom/save";
import { createSides } from "./dom/sides";
import { createSlides } from "./dom/slides";
import { focusTile, reelFromTile, removeTiles, syncTiles } from "./dom/tiles";

const SHARPEN_AFTER_MS = 300;

const dialog = byId("reels", HTMLDialogElement);
const list = byId("reels-list");
const playButton = byId("reels-play");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const eventUrl = () => `/e/${window.viewerHost.token}`;
const photoUrl = (id: string) => `${eventUrl()}/photos/${id}`;

let reels: ReelList = { start: 0, reels: [], total: 0 };
let place = 0;
let currentId = "";
let direction: 1 | -1 = 1;
// Marks this opening's history entry, and tells its answers from those of an earlier one.
let opening = 0;
let hadSound = false;
let hasPressedPlay = false;
let isLoading = false;
let waitingChanges: ((list: ReelList) => ReelList)[] = [];
let sharpenTimer: ReturnType<typeof setTimeout> | undefined;

const current = () => reelAt(reels, place);

const players = createPlayers({
  list,
  screen: () => slides.screen(),
  clipUrl: (id) => `${photoUrl(id)}/clip`,
  startsByItself: () => startsByItself({ reducesMotion: reducedMotion.matches, hasPressedPlay }),
  onPhase: showPhase,
  onMuted: showSound,
  onProgress: showProgress,
  onGone: (id) => remove(id),
});

const slides = createSlides({
  list,
  stillUrl: (id, size) => `${photoUrl(id)}/${size}`,
  onReach: reach,
  onSettle: settle,
  onResize: () => {
    if (!dialog.open) return;
    slides.jumpTo(place);
    drawSlides();
    void sides.showAround(currentId);
    sides.centre();
  },
});

const sides = createSides({ stillUrl: (id) => `${photoUrl(id)}/display`, screen: () => slides.screen(), onStep: goTo });

const { hrefFor } = setUpSave({
  originalUrl: (id) => `${photoUrl(id)}/original`,
  zipUrl: (id) => `${eventUrl()}/photos.zip?ids=${id}`,
  current,
});
setUpComments({ commentsUrl: (id) => `${photoUrl(id)}/comments`, current, onCount: (id, comments) => change(id, { comments }) });
setUpActions({ photoUrl, current, onChange: change, onDeleted: remove });

function drawSlides(): void {
  slides.render(reels, place);
  players.place((id) => placeOf(reels, id));
  players.lookAhead(reelAt(reels, place + direction));
  showSteps(place, reels.total);
}

function drawControls(reel: Reel): void {
  showReel(reel, { isHost: window.viewerHost.isHost, saveHref: hrefFor(reel) });
}

function showCurrent(): void {
  const reel = current();
  if (!reel) return;
  currentId = reel.id;
  slides.render(reels, place);
  players.place((id) => placeOf(reels, id));
  players.show(reel, { ahead: reelAt(reels, place + direction), behind: reelAt(reels, place - direction) });
  void sides.showAround(reel.id);
  drawControls(reel);
  showSteps(place, reels.total);
  announce(reel);
  clearTimeout(sharpenTimer);
  sharpenTimer = setTimeout(() => {
    if (players.phase() !== "playing") slides.sharpen(reel.id);
  }, SHARPEN_AFTER_MS);
}

function goTo(tile: HTMLElement): void {
  if (tile.dataset.clip === undefined) {
    isHandingOver = true;
    dialog.close();
    document.dispatchEvent(new CustomEvent("open-photo", { detail: tile }));
    return;
  }
  const loaded = placeOf(reels, tile.dataset.id ?? "");
  if (loaded === null) {
    startAt(tile);
    return;
  }
  place = loaded;
  slides.jumpTo(place);
  showCurrent();
  slides.sharpen(currentId);
}

function startAt(tile: HTMLElement): void {
  reels = onlyReel(reelFromTile(tile));
  place = 0;
  direction = 1;
  waitingChanges = [];
  slides.jumpTo(0);
  showCurrent();
  slides.sharpen(currentId);
  void loadAround(currentId);
}

function reach(id: string): void {
  const reached = placeOf(reels, id);
  if (!dialog.open || id === currentId || reached === null) return;
  direction = reached < place ? -1 : 1;
  place = reached;
  showCurrent();
}

// Changing the list moves the slides, so it waits until the guest's swipe has come to rest.
function changeList(changeOf: (list: ReelList) => ReelList): void {
  waitingChanges.push(changeOf);
  if (!slides.isMoving()) settle();
}

function settle(): void {
  if (!dialog.open) return;
  const changes = waitingChanges;
  waitingChanges = [];
  if (changes.length > 0) applyChanges(changes);
  if (dialog.open) void loadMore();
}

function applyChanges(changes: ((list: ReelList) => ReelList)[]): void {
  for (const changeOf of changes) reels = changeOf(reels);
  if (reels.reels.length === 0) {
    dialog.close();
    return;
  }
  const kept = placeOf(reels, currentId);
  const lastLoaded = reels.start + reels.reels.length - 1;
  place = kept ?? Math.max(reels.start, Math.min(place, lastLoaded));
  drawSlides();
  slides.jumpTo(place);
  const reel = current();
  if (kept === null) showCurrent();
  else if (reel) drawControls(reel);
}

async function fetchPage(query: string): Promise<ReelPage | null> {
  const answer: unknown = await fetch(`${eventUrl()}/reels?${query}`).then((res) => (res.ok ? res.json() : null)).catch(() => null);
  return parseReelPage(answer);
}

async function loadAround(id: string): Promise<void> {
  const askedBy = opening;
  const page = await fetchPage(`at=${id}`);
  const isStillShown = askedBy === opening && dialog.open && placeOf(reels, id) !== null;
  if (!isStillShown) return;
  if (!page) window.viewerHost.showError("Couldn’t load the other videos.");
  else if (page.reels.length > 0) changeList(() => listOf(page));
}

async function loadMore(): Promise<void> {
  const wanted = pageToLoad(reels, place);
  if (!wanted || isLoading) return;
  const askedBy = opening;
  isLoading = true;
  const page = await fetchPage(`${wanted.kind}=${wanted.than}`);
  isLoading = false;
  const isStillShown = askedBy === opening && dialog.open && reels.reels.some((reel) => reel.point === wanted.than);
  if (page && isStillShown) changeList((loaded) => withPage(loaded, page, wanted.kind));
}

function change(id: string, changes: Parameters<typeof withChanges>[2]): void {
  reels = withChanges(reels, id, changes);
  const changedPlace = placeOf(reels, id);
  const reel = changedPlace === null ? null : reelAt(reels, changedPlace);
  if (!reel) return;
  syncTiles(reel);
  if (id === currentId) drawControls(reel);
}

function remove(id: string): void {
  removeTiles(id);
  changeList((loaded) => withoutReel(loaded, id));
  if (dialog.open) playButton.focus();
}

function open(tile: HTMLElement): void {
  if (dialog.open) return;
  sides.follow(tile);
  opening = Date.now();
  if (history.state?.viewer) history.replaceState({ reels: opening }, "");
  else history.pushState({ reels: opening }, "");
  dialog.showModal();
  playButton.focus();
  players.unlock();
  startAt(tile);
}

function step(delta: 1 | -1): void {
  if (reelAt(reels, place + delta)) slides.glideTo(place + delta, reducedMotion.matches);
}

function togglePlay(): void {
  if (!isStopped(players.phase())) {
    players.pause();
    return;
  }
  hasPressedPlay = true;
  players.play();
}

function toggleSound(): void {
  hadSound = true;
  players.turnSound(players.isMuted());
}

function tap(): void {
  const meaning = tapMeans(players.phase(), { isMuted: players.isMuted(), hadSound });
  if (meaning === "turn-sound-on") toggleSound();
  else if (meaning !== "nothing") togglePlay();
}

document.addEventListener("open-clip", (event) => {
  if (event instanceof CustomEvent && event.detail instanceof HTMLElement) open(event.detail);
});
list.addEventListener("click", () => {
  if (!slides.isMoving()) tap();
});
playButton.addEventListener("click", togglePlay);
byId("reels-sound").addEventListener("click", toggleSound);
byId("reels-previous").addEventListener("click", () => step(-1));
byId("reels-next").addEventListener("click", () => step(1));
byId("reels-close").addEventListener("click", () => dialog.close());

document.addEventListener("keydown", (event) => {
  const isBehindSheet = document.querySelector("dialog.sheet[open]") !== null;
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
  if (!dialog.open || isBehindSheet || hasModifier || event.defaultPrevented) return;
  const action = keyMeans(event.key, document.activeElement?.tagName ?? "");
  if (!action) return;
  event.preventDefault();
  if (action === "next") step(1);
  else if (action === "previous") step(-1);
  else if (action === "step-right") sides.step(1);
  else if (action === "step-left") sides.step(-1);
  else if (event.repeat) return;
  else if (action === "toggle-sound") toggleSound();
  else togglePlay();
});

const isOnOwnEntry = () => history.state?.reels === opening;
window.addEventListener("popstate", () => {
  if (dialog.open && !isOnOwnEntry() && !history.state?.sheet) dialog.close();
  // A sheet closing with the view steps back onto the view's own entry, which has nothing left to show.
  else if (!dialog.open && isOnOwnEntry()) history.back();
});

// A clip opened from the made album closes back into the album.
let isFromAlbum = new URLSearchParams(location.search).has("from-album");
let isHandingOver = false;
dialog.addEventListener("close", () => {
  clearTimeout(sharpenTimer);
  players.stop();
  slides.clear();
  sides.clear();
  announce(null);
  if (isHandingOver) {
    isHandingOver = false;
    return;
  }
  if (isFromAlbum) history.go(isOnOwnEntry() ? -2 : -1);
  else if (isOnOwnEntry()) history.back();
  isFromAlbum = false;
  focusTile(currentId);
});
