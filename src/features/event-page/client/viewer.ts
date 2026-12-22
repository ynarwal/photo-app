// The guest page's photo viewer: opening and closing, the swipe strip, comments, likes, highlights, download and delete.
// The inline page script talks to this module in two ways:
//   window.viewerHost        (in)  what the page knows: who the guest is, the grid's paging state, a few callbacks
//   "open-photo"             (in)  on document, a tile's button.open was tapped; detail is the button
//   "like-photo"/"star-photo" (in) on document, a tile's like or highlight button was tapped; detail is the figure

import { byId, closest, find } from "../../../client/dom/find";
import { recentTime } from "../../../core/comment-format";
import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { centreOf, containRect, dragPose, fling, poseCss, poseFor, progressSpeed, REST, spring, type Point, type Pose, type Rect, type Sample } from "./_flight";
import { ANNOUNCE_WAIT_MS, photoAnnouncement } from "./_photo-announcement";
import { setUpPhotoLink } from "./dom/photo-link";
import { setUpAlbumPick } from "./dom/viewer-album-pick";
import { setUpMore } from "./dom/viewer-more";
import { setUpBar } from "./dom/viewer-bar";
import { setUpComments } from "./dom/viewer-comments";
import { setUpSideSlides } from "./dom/side-slides";
import { setUpReactions } from "./dom/viewer-reactions";
import { setUpSave } from "./dom/viewer-save";
import { DISPLAY_RETRIES, needsFullSize, photosToFetch, pressedFetch, retryAfterFailure, slideFetch, type PhotoFetch } from "./_viewer-loading";
import { timingOf } from "./dom/motion";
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

type Sibling = "previousElementSibling" | "nextElementSibling";

const SETTLE_MS = 120;
const CLOSE_DRAG_DISTANCE = 120;
const CLOSE_DRAG_START = 10;
const MIN_FADE = 0.2;
const FADE_RANGE = CLOSE_DRAG_DISTANCE * 3;
const SWIPE_DISTANCE = 50;
const FLICK_SPEED = 500;
const DRAG_SHRINK = 0.4;
const FADE_MS = 250;
const FADE_EASING = "cubic-bezier(0.2, 0, 0, 1)";
const LANDING_WAIT_MS = 400;

const host = window.viewerHost;
const photoUrl = (id: string) => `/e/${host.token}/photos/${id}`;
const displayUrl = (id: string) => `${photoUrl(id)}/display`;

const viewer = byId("viewer", HTMLDialogElement);
const stage = byId("stage");
const slidePrev = byId("slide-prev");
const full = byId("full", HTMLImageElement);
const grid = byId("grid");
const deleteSheet = byId("delete-sheet", HTMLDialogElement);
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

function neighbour(figure: HTMLElement, key: Sibling): HTMLElement | null {
  let f = figure[key] as HTMLElement | null;
  while (f && (f.hidden || f.tagName !== "FIGURE")) f = f[key] as HTMLElement | null;
  return f?.querySelector<HTMLElement>("button.open") ?? null;
}

// ---- Opening, closing and moving between photos

const { fetchImage, showSlide, isSharp } = setUpSideSlides(displayUrl);
const idOf = (button: HTMLElement | null) => button?.dataset.id ?? null;

function startFetches(fetches: PhotoFetch[]) {
  for (const fetch of fetches) {
    if (fetch.slot === "centre") swapFullWhenDecoded(fetch, DISPLAY_RETRIES);
    else if (fetch.slot === "prev" || fetch.slot === "next") showSlide(fetch.slot, fetch);
    else preloads.warmed = fetchImage(fetch);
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
    if (needsFullSize(screen)) loadFullSize();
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

function countPosition(figure: HTMLElement) {
  const shownFigures = [...grid.children].filter((f): f is HTMLElement => f.tagName === "FIGURE" && !(f as HTMLElement).hidden && f.querySelector("button.open") !== null);
  place = shownFigures.indexOf(figure) + 1;
  totalShown = shownFigures.length + host.unloaded();
}

let announceTimer: ReturnType<typeof setTimeout> | undefined;
function announceSoon(text: string) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    byId("photo-announce").textContent = text;
  }, ANNOUNCE_WAIT_MS);
}

function show(button: HTMLElement | null, step: -1 | 0 | 1 = 0) {
  if (!button) return;
  land();
  const isGoingBack = !!current && !!(button.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING);
  current = button;
  const id = button.dataset.id!;
  const thumb = find(button, "img", HTMLImageElement);
  resetZoom();
  const placeholder = byId("placeholder", HTMLImageElement);
  placeholder.src = thumb.src;
  const width = Number(button.dataset.w);
  const height = Number(button.dataset.h);
  const isSized = width > 0 && height > 0;
  placeholder.classList.toggle("sized", isSized);
  if (isSized) {
    placeholder.style.setProperty("--ar", `${width} / ${height}`);
    placeholder.style.setProperty("--ar-num", String(width / height));
  }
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
  if (step === 0) countPosition(figure);
  else place += step;
  byId("position").textContent = place > 0 ? `${place} of ${totalShown}` : "";
  announceSoon(photoAnnouncement(name, place, totalShown));
  byId("delete").hidden = !host.isHost && figure.dataset.mine !== "1";
  showReport(figure);
  const saveLink = byId("download", HTMLAnchorElement);
  saveLink.href = `${photoUrl(id)}/original`;
  saveLink.download = button.dataset.saveName ?? "";
  const before = neighbour(figure, "previousElementSibling");
  const after = neighbour(figure, "nextElementSibling");
  const beyondBefore = before && neighbour(figureOf(before), "previousElementSibling");
  const beyondAfter = after && neighbour(figureOf(after), "nextElementSibling");
  if (!before) showSlide("prev", null);
  if (!after) showSlide("next", null);
  startFetches(photosToFetch({ centre: id, before: idOf(before), after: idOf(after), beyondBefore: idOf(beyondBefore), beyondAfter: idOf(beyondAfter), isGoingBack }));
  if (!beyondAfter && host.unloaded() > 0) {
    host.loadMore().then(() => {
      if (current !== button) return;
      const more = idOf(neighbour(figure, "nextElementSibling"));
      showSlide("next", more ? slideFetch("next", more) : null);
    });
  }
  if (viewer.open) centerStage();
  syncLike();
  syncStar();
  commentsBox?.replaceChildren();
  showCommentCount(Number(figure.dataset.comments || 0));
  if (commentsOpen() || wide.matches) loadComments();
}

// ---- The photo flying between its grid tile and the stage
// While it flies, a lone copy of the photo (the flyer) stands in for the stage's centre slide.

const flyer = document.createElement("img");
flyer.id = "flyer";
flyer.alt = "";
flyer.hidden = true;
viewer.prepend(flyer);
const slideFull = byId("slide-full");
const chrome = find(viewer, ".col");

let flight: Animation | null = null;
let fades: Animation[] = [];
let flyingTile: HTMLElement | null = null;
let closing = false;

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

function shownSource(): string {
  const isFullShown = !slideFull.classList.contains("loading") && full.currentSrc !== "";
  return isFullShown ? full.currentSrc : find(current!, "img", HTMLImageElement).currentSrc;
}

function tileOnScreen(button: HTMLElement | undefined): HTMLImageElement | null {
  const img = button?.querySelector("img");
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  const box = img.getBoundingClientRect();
  const isOnScreen = box.width > 0 && box.bottom > 0 && box.top < innerHeight;
  return isOnScreen ? img : null;
}

function bringTileIntoView(button: HTMLElement) {
  const img = find(button, "img", HTMLImageElement);
  const headerBottom = Math.max(0, document.getElementById("top")?.getBoundingClientRect().bottom ?? 0);
  const box = img.getBoundingClientRect();
  const isFullyShown = box.top >= headerBottom && box.bottom <= innerHeight;
  if (!isFullyShown) img.scrollIntoView({ block: "center", behavior: "instant" });
}

function hideTile(tile: HTMLElement | null) {
  if (flyingTile) flyingTile.style.visibility = "";
  flyingTile = tile;
  if (tile) tile.style.visibility = "hidden";
}

function takeOff(src: string, tile: HTMLElement | null, pose: Pose) {
  const photo = restingPhoto();
  flyer.src = src;
  Object.assign(flyer.style, { left: `${photo.x}px`, top: `${photo.y}px`, width: `${photo.width}px`, height: `${photo.height}px` }, poseCss(pose));
  flyer.hidden = false;
  viewer.classList.add("flying");
  hideTile(tile);
}

function land() {
  flight?.cancel();
  flight = null;
  replaceFades([]);
  flyer.hidden = true;
  flyer.removeAttribute("src");
  viewer.classList.remove("flying");
  hideTile(null);
}

function flyTo(pose: Pose, speed: number): Animation {
  flight?.commitStyles();
  flight?.cancel();
  const from = { transform: flyer.style.transform, clipPath: flyer.style.clipPath };
  flight = flyer.animate([from, poseCss(pose)], { ...timingOf(spring(speed)), fill: "both" });
  return flight;
}

function hasLanded(animation: Animation): Promise<boolean> {
  return animation.finished.then(
    () => true,
    () => false,
  );
}

function flyerCentre(photo: Rect): Point {
  const offset = new DOMMatrixReadOnly(getComputedStyle(flyer).transform);
  const centre = centreOf(photo);
  return { x: centre.x + offset.e, y: centre.y + offset.f };
}

function replaceFades(next: Animation[]) {
  for (const fade of fades) fade.cancel();
  fades = next;
}

// Only the controls show in .col while the flyer stands in for the photo, so fading it fades just the controls.
function fadeChrome(direction: "in" | "out") {
  const isIn = direction === "in";
  const options: KeyframeAnimationOptions = { duration: FADE_MS, easing: FADE_EASING, fill: isIn ? "none" : "forwards" };
  const backdrop = getComputedStyle(viewer).backgroundColor;
  const opacity = Number(getComputedStyle(chrome).opacity);
  replaceFades([
    viewer.animate({ backgroundColor: isIn ? ["transparent", backdrop] : [backdrop, "transparent"] }, options),
    chrome.animate({ opacity: isIn ? [0, 1] : [opacity, 0] }, options),
  ]);
}

function fullShown(): Promise<void> {
  if (!slideFull.classList.contains("loading")) return Promise.resolve();
  return new Promise((resolve) => full.addEventListener("load", () => resolve(), { once: true }));
}

// The flyer holds still over the stage a little longer if the sharp photo hasn't arrived, so the blurred placeholder doesn't flash.
async function flyIn(tile: HTMLImageElement, from: Rect) {
  takeOff(tile.currentSrc, tile, poseFor(restingPhoto(), from));
  const animation = flyTo(REST, 0);
  fadeChrome("in");
  if (!(await hasLanded(animation))) return;
  await Promise.race([fullShown(), new Promise((resolve) => setTimeout(resolve, LANDING_WAIT_MS))]);
  if (flight === animation) land();
}

async function flyOut(release: Point) {
  bringTileIntoView(current!);
  const tile = tileOnScreen(current);
  if (!tile) {
    const fade = viewer.animate({ opacity: [1, 0], transform: ["none", "scale(0.92)"] }, { duration: FADE_MS, easing: FADE_EASING, fill: "forwards" });
    replaceFades([fade]);
    await hasLanded(fade);
    return;
  }
  const photo = restingPhoto();
  if (flyer.hidden) takeOff(shownSource(), tile, poseFor(photo, zoomedPhoto()));
  else hideTile(tile);
  const to = tile.getBoundingClientRect();
  const speed = progressSpeed(release, flyerCentre(photo), centreOf(to));
  const animation = flyTo(poseFor(photo, to), speed);
  fadeChrome("out");
  await hasLanded(animation);
}

function settleBack(release: Point) {
  const photo = restingPhoto();
  const speed = progressSpeed(release, flyerCentre(photo), centreOf(photo));
  const faded = getComputedStyle(viewer).backgroundColor;
  viewer.style.removeProperty("--fade");
  const backdrop = getComputedStyle(viewer).backgroundColor;
  const animation = flyTo(REST, speed);
  replaceFades([viewer.animate({ backgroundColor: [faded, backdrop] }, { duration: FADE_MS, easing: FADE_EASING })]);
  hasLanded(animation).then((landed) => {
    if (landed) land();
  });
}

function openViewer(button: HTMLElement) {
  const tile = reducedMotion.matches ? null : tileOnScreen(button);
  const from = tile?.getBoundingClientRect();
  show(button);
  history.pushState({ viewer: true }, "");
  viewer.showModal();
  centerStage();
  revealBar();
  if (tile && from) flyIn(tile, from);
}

async function closeViewer(release: Point = { x: 0, y: 0 }) {
  if (!viewer.open || closing) return;
  if (reducedMotion.matches) {
    viewer.close();
    return;
  }
  closing = true;
  try {
    await flyOut(release);
  } finally {
    closing = false;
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

const { revealBar, stopHiding } = setUpBar({ viewer, bar: byId("viewer-bar"), commentsPanel, commentsBox, commentsOpen, step: (delta) => byId(delta < 0 ? "prev" : "next").click() });

document.addEventListener("open-photo", (e) => openViewer((e as CustomEvent<HTMLElement>).detail));
window.addEventListener("popstate", () => {
  if (history.state?.viewer) return;
  // Left open inside the closed viewer, the question would block every tap on the page.
  deleteSheet.close();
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
  land();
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
byId("prev").addEventListener("click", () => show(neighbour(figureOf(current!), "previousElementSibling"), -1));
byId("next").addEventListener("click", () => show(neighbour(figureOf(current!), "nextElementSibling"), 1));
byId("close").addEventListener("click", () => closeViewer());
stage.addEventListener("click", revealBar);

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

let scrollTimer: ReturnType<typeof setTimeout> | undefined;
function settleStrip() {
  const width = stage.clientWidth;
  if (!width) return;
  const offset = slidePrev.hidden ? 0 : width;
  const moved = Math.round((stage.scrollLeft - offset) / width);
  if (moved === 0) return;
  stepTo(moved < 0 ? -1 : 1);
}

stage.addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(settleStrip, SETTLE_MS);
});
stage.addEventListener("scrollend", () => {
  clearTimeout(scrollTimer);
  settleStrip();
});

const { zoomNow, isPinching, resetZoom, loadFullSize } = setUpZoom({
  stage,
  full,
  reducedMotion,
  current: () => current,
  photoSize: restingPhoto,
  photoUrl,
  cancelDrag: () => {
    drag = null;
  },
});

let drag: { start: Point; photo: Rect; active: boolean; samples: Sample[] } | null = null;
stage.addEventListener("pointerdown", (e) => {
  const isFlightMoving = flight?.playState === "running";
  const isBusy = zoomNow().scale > 1 || isFlightMoving || closing;
  if (!e.isPrimary || isBusy) return;
  drag = { start: { x: e.clientX, y: e.clientY }, photo: restingPhoto(), active: false, samples: [] };
});
stage.addEventListener("pointermove", (e) => {
  if (!drag || isPinching()) return;
  const moved = { x: e.clientX - drag.start.x, y: e.clientY - drag.start.y };
  const isDownward = moved.y > CLOSE_DRAG_START && moved.y > Math.abs(moved.x);
  if (!drag.active && isDownward) {
    drag.active = true;
    stage.setPointerCapture(e.pointerId);
    if (!reducedMotion.matches) {
      land();
      takeOff(shownSource(), current!.querySelector("img"), REST);
    }
  }
  if (!drag.active || reducedMotion.matches) return;
  drag.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  const scale = 1 - DRAG_SHRINK * Math.min(1, Math.max(0, moved.y) / innerHeight);
  Object.assign(flyer.style, poseCss(dragPose(drag.photo, drag.start, moved, scale)));
  viewer.style.setProperty("--fade", String(Math.max(MIN_FADE, 1 - moved.y / FADE_RANGE)));
});

function endDrag(e: PointerEvent) {
  if (!drag) return;
  const { start, active, samples } = drag;
  drag = null;
  if (!active) {
    revealBar();
    return;
  }
  const isLetGo = e.type === "pointerup";
  const release = fling(isLetGo ? [...samples, { x: e.clientX, y: e.clientY, t: e.timeStamp }] : samples);
  const isFlickDown = release.y > FLICK_SPEED;
  const isPulledFar = e.clientY - start.y >= CLOSE_DRAG_DISTANCE && release.y > -FLICK_SPEED;
  const isClose = isLetGo && (isFlickDown || isPulledFar);
  if (isClose) closeViewer(release);
  else if (!reducedMotion.matches) settleBack(release);
}
stage.addEventListener("pointerup", endDrag);
stage.addEventListener("pointercancel", endDrag);

const { syncLike, syncStar } = setUpReactions({ host, photoUrl, current: () => current });

setUpSave(() => current);

setUpPhotoLink({ host, grid, viewer, current: () => current, openViewer });

// ---- Report to host

function showReport(figure: HTMLElement) {
  const button = document.getElementById("report") as HTMLButtonElement | null;
  if (!button) return;
  const isOthers = figure.dataset.mine !== "1" && figure.dataset.pending !== "1";
  const isReported = figure.dataset.reported === "1";
  button.hidden = !isOthers;
  button.disabled = isReported;
  const text = isReported ? "Reported" : "Report to host";
  find(button, ".label").textContent = text;
  button.setAttribute("aria-label", text);
}

document.getElementById("report")?.addEventListener("click", async () => {
  const figure = figureOf(current!);
  const res = await fetch(`${photoUrl(current!.dataset.id!)}/report`, { method: "POST" }).catch(() => null);
  if (!res?.ok) {
    host.showToast("Couldn’t report the photo.");
    return;
  }
  figure.dataset.reported = "1";
  showReport(figure);
  host.showToast("Reported. The host will take a look.");
});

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

byId("delete").addEventListener("click", () => {
  byId("delete-title").textContent = host.isHost ? "Delete this photo for everyone? This can’t be undone." : "Delete your photo? This can’t be undone.";
  deleteSheet.showModal();
});
byId("delete-cancel").addEventListener("click", () => deleteSheet.close());
byId("delete-x").addEventListener("click", () => deleteSheet.close());
deleteSheet.addEventListener("click", (e) => {
  if (e.target === deleteSheet) deleteSheet.close();
});
deleteSheet.addEventListener("close", () => byId("delete").focus());
deleteSheet.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const stops = [...deleteSheet.querySelectorAll("button")];
  const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
  if (document.activeElement !== edge) return;
  e.preventDefault();
  (e.shiftKey ? stops[stops.length - 1]! : stops[0]!).focus();
});
let sheetStartY: number | null = null;
deleteSheet.addEventListener("pointerdown", (e) => {
  sheetStartY = e.clientY;
});
deleteSheet.addEventListener("pointerup", (e) => {
  if (sheetStartY !== null && e.clientY - sheetStartY >= SWIPE_DISTANCE) deleteSheet.close();
  sheetStartY = null;
});
byId("delete-confirm", HTMLButtonElement).addEventListener("click", async (e) => {
  const button = e.currentTarget as HTMLButtonElement;
  const res = await whileBusy(button, () => fetch(`${photoUrl(current!.dataset.id!)}/delete`, { method: "POST" }).catch(() => null));
  if (!res?.ok) {
    refocusAfterBusy(button);
    host.showToast("Couldn’t delete the photo.");
    return;
  }
  const figure = figureOf(current!);
  focusAfterDelete = neighbour(figure, "nextElementSibling") || neighbour(figure, "previousElementSibling") || byId("add");
  figure.remove();
  deleteSheet.close();
  viewer.close();
  host.photoDeleted();
});
