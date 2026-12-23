// The guest page's viewer for photos and videos: opening and closing, the swipe strip, comments, likes, highlights, download and delete.
// The inline page script talks to this module in two ways:
//   window.viewerHost        (in)  what the page knows: who the guest is, the grid's paging state, a few callbacks
//   "open-photo"             (in)  on document, a tile's button.open was tapped; detail is the button
//   "like-photo"/"star-photo" (in) on document, a tile's like or highlight button was tapped; detail is the figure

import { byId, closest, find } from "../../../client/dom/find";
import { recentTime } from "../../../core/comment-format";
import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { setUpStrip } from "../../../client/dom/strip";
import { loadUntil, neighbour } from "../../../client/dom/tile-order";
import { containRect, type Point, type Rect } from "./_flight";
import { ANNOUNCE_WAIT_MS, announcement, kindOf } from "./_media-words";
import { setUpPhotoLink } from "./dom/photo-link";
import { setUpAlbumPick } from "./dom/viewer-album-pick";
import { setUpMore } from "./dom/viewer-more";
import { setUpBar } from "./dom/viewer-bar";
import { removeTiles, setUpDelete } from "./dom/viewer-delete";
import { bringTileIntoView, setUpFlight, tileOnScreen } from "./dom/viewer-flight";
import { setUpPullDown } from "./dom/viewer-pull";
import { setUpReport } from "./dom/viewer-report";
import { setUpVideo } from "./dom/viewer-video";
import { placeInGrid } from "./dom/viewer-order";
import { setUpComments } from "./dom/viewer-comments";
import { showPlaceholder } from "./dom/placeholder";
import { setUpSideSlides } from "./dom/side-slides";
import { setUpReactions } from "./dom/viewer-reactions";
import { setUpSave } from "./dom/viewer-save";
import { DISPLAY_RETRIES, needsFullSize, photosToFetch, pressedFetch, retryAfterFailure, slideFetch, type PhotoFetch } from "./_viewer-loading";
import { setUpZoom } from "./dom/viewer-zoom";

type ViewerHost = {
  isHost: boolean;
  token: string;
  guest(): string;
  askName(title: string, then: () => void): void;
  showToast(message: string, ms?: number): void;
  hideToast(): void;
  unloaded(): number;
  activeAlbum(): string;
  loadMore(limit?: number): Promise<void>;
  setLikeLabel(figure: HTMLElement): void;
  photoDeleted(): void;
  starChanged(): void;
};
declare global {
  interface Window {
    viewerHost: ViewerHost;
  }
}

const host = window.viewerHost;
const photoUrl = (id: string) => `/e/${host.token}/photos/${id}`;
const displayUrl = (id: string) => `${photoUrl(id)}/display`;

const viewer = byId("viewer", HTMLDialogElement);
const stage = byId("stage");
const slidePrev = byId("slide-prev");
const full = byId("full", HTMLImageElement);
const grid = byId("grid");
const commentsPanel = document.getElementById("comments-panel");
const commentsScrim = document.getElementById("comments-scrim");
const commentsBox = document.getElementById("comments");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px)");

let current: HTMLElement | undefined;
let focusAfterDelete: HTMLElement | null = null;
// Holds the images that only preload, so they are not dropped before they finish.
const preloads: { warmed?: HTMLImageElement; touched?: HTMLImageElement } = {};

function figureOf(button: HTMLElement): HTMLElement {
  return closest(button, "figure");
}

// ---- Opening, closing and moving between photos

const { fetchImage, showSlide, isSharp } = setUpSideSlides(displayUrl);
const idOf = (button: HTMLElement | null) => button?.dataset.id ?? null;

function startFetches(fetches: PhotoFetch[], sides: { prev: HTMLElement | null; next: HTMLElement | null }) {
  for (const fetch of fetches) {
    if (fetch.slot === "centre") swapFullWhenDecoded(fetch, DISPLAY_RETRIES);
    else if (fetch.slot === "prev" || fetch.slot === "next") {
      const button = sides[fetch.slot];
      showSlide(fetch.slot, button && { fetch, button });
    } else preloads.warmed = fetchImage(fetch);
  }
}

// The centre image changes source only once the new one is decoded; the placeholder covers the wait.
function swapFullWhenDecoded(fetch: PhotoFetch, retriesLeft: number) {
  const loader = fetchImage(fetch);
  const swap = () => {
    if (current?.dataset.id !== fetch.id) return;
    if (slideFull.classList.contains("loading")) full.src = displayUrl(fetch.id);
    slideFull.classList.remove("loading");
    const screen = { isCoarsePointer: matchMedia("(pointer: coarse)").matches, width: stage.clientWidth, height: stage.clientHeight, pixelRatio: devicePixelRatio };
    if (canZoom() && needsFullSize(screen)) loadFullSize();
  };
  const retry = () => {
    const next = retryAfterFailure(retriesLeft);
    if (next === "give up") return;
    let isRetried = false;
    const retryOnce = () => {
      if (isRetried) return;
      isRetried = true;
      window.removeEventListener("online", retryOnce);
      if (current?.dataset.id === fetch.id) swapFullWhenDecoded(fetch, next.retriesLeft);
    };
    window.addEventListener("online", retryOnce);
    setTimeout(retryOnce, next.waitMs);
  };
  loader.decode().then(swap, retry);
}

// Counted once when the viewer opens; each step then moves `place` by one.
let place = 0;
let totalShown = 0;

let announceTimer: ReturnType<typeof setTimeout> | undefined;
function announceSoon(text: string) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    byId("photo-announce").textContent = text;
  }, ANNOUNCE_WAIT_MS);
}

function show(button: HTMLElement | null, step: -1 | 0 | 1 = 0) {
  if (!button) return;
  flight.land();
  const isGoingBack = !!current && !!(button.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING);
  current = button;
  const id = button.dataset.id!;
  const thumb = find(button, "img", HTMLImageElement);
  resetZoom();
  showPlaceholder(byId("placeholder", HTMLImageElement), button);
  const isSharpAlready = isSharp(id);
  // Sync only here, so the strip never jumps back to the centre before its new photo is painted.
  full.decoding = isSharpAlready ? "sync" : "async";
  if (isSharpAlready) full.src = displayUrl(id);
  slideFull.classList.toggle("loading", !isSharpAlready);
  full.alt = thumb.alt;
  const name = button.dataset.name!;
  byId("who").textContent = name;
  byId("when").textContent = recentTime(Number(button.dataset.taken ?? button.dataset.at), Date.now());
  const figure = figureOf(button);
  if (step === 0) ({ place, total: totalShown } = placeInGrid(figure, host.unloaded()));
  else place += step;
  byId("position").textContent = place > 0 ? `${place} of ${totalShown}` : "";
  const kind = kindOf(button);
  announceSoon(announcement({ name, clipMs: kind === "video" ? Number(button.dataset.clip) : null, place, total: totalShown }));
  showKind(kind);
  byId("delete").hidden = !host.isHost && figure.dataset.mine !== "1";
  showReport(button);
  showSave(button);
  const before = neighbour(figure, "previousElementSibling");
  const after = neighbour(figure, "nextElementSibling");
  const beyondBefore = before && neighbour(figureOf(before), "previousElementSibling");
  const beyondAfter = after && neighbour(figureOf(after), "nextElementSibling");
  if (!before) showSlide("prev", null);
  if (!after) showSlide("next", null);
  video.show(button, isGoingBack ? { ahead: before, behind: after } : { ahead: after, behind: before });
  startFetches(photosToFetch({ centre: id, before: idOf(before), after: idOf(after), beyondBefore: idOf(beyondBefore), beyondAfter: idOf(beyondAfter), isGoingBack }), { prev: before, next: after });
  if (!beyondAfter && host.unloaded() > 0) {
    loadUntil(() => current !== button || neighbour(figure, "nextElementSibling") !== null, host).then(() => {
      if (current !== button) return;
      const found = neighbour(figure, "nextElementSibling");
      const id = idOf(found);
      showSlide("next", found && id ? { fetch: slideFetch("next", id), button: found } : null);
      if (!isGoingBack) video.lookAhead(found);
    });
  }
  if (viewer.open) centerStage();
  syncLike();
  syncStar();
  commentsBox?.replaceChildren();
  showCommentCount(Number(figure.dataset.comments || 0));
  if (commentsOpen() || wide.matches) loadComments();
}

function canZoom(): boolean {
  return current?.dataset.clip === undefined;
}

// A host on a phone finds some of the bar's buttons in the More sheet instead.
function buttonsFor(action: string) {
  return viewer.querySelectorAll(`#${action}, [data-action="${action}"]`);
}

function showKind(kind: "photo" | "video") {
  viewer.setAttribute("aria-label", kind === "photo" ? "Photo" : "Video");
  for (const button of buttonsFor("use-as-cover")) button.toggleAttribute("hidden", kind === "video");
  for (const button of buttonsFor("delete")) button.setAttribute("aria-label", `Delete ${kind}`);
  for (const button of buttonsFor("copy-link")) button.setAttribute("aria-label", `Copy link to ${kind}`);
}

// ---- The photo or video flying between its grid tile and the stage

const slideFull = byId("slide-full");
let isClosing = false;

function aspectOf(button: HTMLElement): number {
  const width = Number(button.dataset.w);
  const height = Number(button.dataset.h);
  if (width > 0 && height > 0) return width / height;
  const thumb = find(button, "img", HTMLImageElement);
  return thumb.naturalWidth > 0 ? thumb.naturalWidth / thumb.naturalHeight : 1;
}

function restingPhoto(): Rect {
  return containRect(aspectOf(current!), slideFull.getBoundingClientRect());
}

function zoomedPhoto(): Rect {
  const zoom = zoomNow();
  const box = restingPhoto();
  const width = box.width * zoom.scale;
  const height = box.height * zoom.scale;
  return { x: box.x + (box.width - width) / 2 + zoom.x, y: box.y + (box.height - height) / 2 + zoom.y, width, height };
}

function shownPicture(): HTMLImageElement | HTMLVideoElement {
  const isFullShown = !slideFull.classList.contains("loading") && full.currentSrc !== "";
  return video.picture() ?? (isFullShown ? full : find(current!, "img", HTMLImageElement));
}

const video = setUpVideo({ slide: slideFull, photoUrl, reducedMotion, shape: aspectOf, onGone: leaveGone });

const flight = setUpFlight({ viewer, tile: () => current, restingBox: restingPhoto, shownBox: zoomedPhoto, shownPicture });

function fullShown(): Promise<void> {
  if (!slideFull.classList.contains("loading")) return Promise.resolve();
  return new Promise((resolve) => full.addEventListener("load", () => resolve(), { once: true }));
}

function openViewer(button: HTMLElement) {
  const tile = reducedMotion.matches ? null : tileOnScreen(button);
  const from = tile?.getBoundingClientRect();
  video.unlock();
  show(button);
  history.pushState({ viewer: true }, "");
  viewer.showModal();
  if (button.dataset.clip) video.focusPlay();
  centerStage();
  revealBar();
  if (tile && from) void flight.flyIn(tile, from, fullShown());
}

async function closeViewer(release: Point = { x: 0, y: 0 }) {
  if (!viewer.open || isClosing) return;
  video.suspend();
  if (reducedMotion.matches) {
    viewer.close();
    return;
  }
  isClosing = true;
  try {
    await flight.flyOut(release);
  } finally {
    isClosing = false;
    viewer.close();
  }
}

// Start fetching the display copy as the finger lands, about 100 ms before the click.
grid.addEventListener("pointerdown", (e) => {
  const button = (e.target as HTMLElement).closest<HTMLElement>("button.open");
  const isSelecting = document.body.classList.contains("selecting");
  if (!button || isSelecting) return;
  preloads.touched = fetchImage(pressedFetch(button.dataset.id!));
}, { passive: true });
// The finger is scrolling the grid, so the photo under it won't open.
grid.addEventListener("pointercancel", () => preloads.touched?.removeAttribute("src"));

const { showCommentCount, loadComments, commentsOpen, closeComments } = setUpComments({ host, photoUrl, current: () => current, viewer, wide });

const { revealBar, stopHiding } = setUpBar({ viewer, bar: byId("viewer-bar"), commentsPanel, wide, isZoomed: () => zoomNow().scale > 1, commentsOpen, step: (delta) => byId(delta < 0 ? "prev" : "next").click() });

document.addEventListener("open-photo", (e) => openViewer((e as CustomEvent<HTMLElement>).detail));
window.addEventListener("popstate", () => {
  if (history.state?.viewer) return;
  // Left open inside the closed viewer, the question would block every tap on the page.
  closeDeleteSheet();
  closeViewer();
});
// A photo opened from the made album closes back into the album.
let isFromAlbum = new URLSearchParams(location.search).has("from-album");
viewer.addEventListener("close", () => {
  const isOnViewerEntry = history.state?.viewer === true;
  if (isFromAlbum) history.go(isOnViewerEntry ? -2 : -1);
  else if (isOnViewerEntry) history.back();
  isFromAlbum = false;
});
viewer.addEventListener("close", () => {
  flight.land();
  video.stop();
  viewer.style.removeProperty("--fade");
  for (const img of [full, byId("prev-img"), byId("next-img")]) img.removeAttribute("src");
  stopHiding();
  announceSoon("");
  resetZoom();
  commentsPanel?.classList.remove("open");
  if (commentsScrim) commentsScrim.hidden = true;
  if (focusAfterDelete) focusAfterDelete.focus({ preventScroll: true });
  else if (current) {
    bringTileIntoView(current);
    current.focus({ preventScroll: true });
  }
  focusAfterDelete = null;
});
viewer.addEventListener("cancel", (e) => {
  if (commentsOpen() && !wide.matches) {
    e.preventDefault();
    closeComments();
    return;
  }
  if (!e.cancelable) return;
  e.preventDefault();
  closeViewer();
});

full.addEventListener("load", () => byId("slide-full").classList.remove("loading"));
const arrows = [byId("prev"), byId("next")];
arrows.forEach((arrow, i) => arrow.addEventListener("click", (e) => (e.detail > 0 && pull.hasJustPulled()) || stepTo(i === 0 ? -1 : 1)));
byId("close").addEventListener("click", () => closeViewer());
stage.addEventListener("click", (e) => {
  revealBar();
  const isOnControl = e.target instanceof Element && e.target.closest("button, a") !== null;
  if (!isOnControl && !pull.hasJustPulled()) video.tap();
});

// ---- The swipe strip and drag-down-to-close

function centerStage() {
  stage.scrollLeft = slidePrev.hidden ? 0 : stage.clientWidth;
}

function stepTo(delta: -1 | 1) {
  const target = neighbour(figureOf(current!), delta < 0 ? "previousElementSibling" : "nextElementSibling");
  if (target) show(target, delta);
  else centerStage();
  revealBar();
}

setUpStrip({ stage, handles: arrows, reducedMotion, hasPrevious: () => !slidePrev.hidden, step: stepTo, onHandleDrag: () => pull.cancel() });

const { zoomNow, resetZoom, loadFullSize } = setUpZoom({
  stage,
  full,
  reducedMotion,
  current: () => current,
  canZoom,
  photoSize: restingPhoto,
  photoUrl,
  cancelDrag: () => pull.cancel(),
});

const pull = setUpPullDown({
  areas: [stage, ...arrows],
  flight,
  reducedMotion,
  restingBox: restingPhoto,
  isBlocked: () => zoomNow().scale > 1 || flight.isMoving() || isClosing,
  onStart: video.suspend,
  onTap: revealBar,
  onBack: video.resume,
  close: (release) => void closeViewer(release),
});

const { syncLike, syncStar } = setUpReactions({ host, photoUrl, current: () => current });

const { showSave } = setUpSave({ photoUrl, zipUrl: (id) => `/e/${host.token}/photos.zip?ids=${id}`, current: () => current });

setUpPhotoLink({ host, grid, viewer, current: () => current, openViewer });

const { showReport } = setUpReport({ host, photoUrl, current: () => current });

// ---- Cover
document.getElementById("use-as-cover")?.addEventListener("click", async (e) => {
  const button = e.currentTarget as HTMLButtonElement;
  const res = await whileBusy(button, () => fetch(`${photoUrl(current!.dataset.id!)}/cover`, { method: "POST" }).catch(() => null));
  refocusAfterBusy(button);
  host.showToast(res?.ok ? "Cover photo set" : "Couldn’t set the cover photo.");
});

setUpAlbumPick({ host, photoUrl, current: () => current });
setUpMore();

// ---- Delete

const { closeDeleteSheet } = setUpDelete({
  host,
  photoUrl,
  current: () => current,
  onDeleted: (tile) => {
    focusAfterDelete = nearest(tile) ?? byId("add");
    removeTiles(tile);
    viewer.close();
  },
});

function nearest(tile: HTMLElement): HTMLElement | null {
  return neighbour(figureOf(tile), "nextElementSibling") ?? neighbour(figureOf(tile), "previousElementSibling");
}

// A video deleted by someone else since the page loaded.
function leaveGone(id: string) {
  const gone = current;
  if (!gone || gone.dataset.id !== id) return;
  const next = nearest(gone);
  focusAfterDelete = next ? null : byId("add");
  removeTiles(gone);
  if (next) show(next);
  else viewer.close();
}
