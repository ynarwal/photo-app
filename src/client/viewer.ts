// The guest page's photo viewer: opening and closing, the swipe strip, comments, likes, highlights, download and delete.
// The inline page script talks to this module in two ways:
//   window.viewerHost        (in)  what the page knows: who the guest is, the grid's paging state, a few callbacks
//   "open-photo"             (in)  on document, a tile's button.open was tapped; detail is the button
//   "like-photo"/"star-photo" (in) on document, a tile's like or highlight button was tapped; detail is the figure

import { commentInitials, keyboardOffset, recentTime } from "../comment-format";
import { whileBusy } from "./_busy";
import { centreOf, containRect, dragPose, fling, poseCss, poseFor, progressSpeed, REST, spring, type Point, type Pose, type Rect, type Sample } from "./_flight";

type ViewerHost = {
  isHost: boolean;
  token: string;
  guest(): string;
  askName(title: string, then: () => void): void;
  showToast(message: string): void;
  unloaded(): number;
  activeAlbum(): string;
  loadMore(): Promise<void>;
  setLikeLabel(figure: HTMLElement): void;
  photoDeleted(): void;
  starChanged(): void;
};
declare global {
  interface Window {
    viewerHost: ViewerHost;
  }
}

type Comment = { id: number | string; guest_name: string; body: string; created_at?: number };
type Sibling = "previousElementSibling" | "nextElementSibling";

const SETTLE_MS = 120;
const CLOSE_DRAG_DISTANCE = 120;
const CLOSE_DRAG_START = 10;
const MIN_FADE = 0.2;
const FADE_RANGE = CLOSE_DRAG_DISTANCE * 3;
const SWIPE_DISTANCE = 50;
const BAR_HIDE_MS = 3000;
const COMMENT_COUNT_WARNING = 50;
const HIGHLIGHT_NOTE_MS = 4000;
const SPRING_MS = 200;
const MAX_ZOOM = 4;
const FULL_SIZE_ZOOM = 1.5;
const ZOOM_SNAP_BACK = 1.05;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 40;
const TAP_SLOP = 10;
const FLICK_SPEED = 500;
const DRAG_SHRINK = 0.4;
const FADE_MS = 250;
const FADE_EASING = "cubic-bezier(0.2, 0, 0, 1)";
const FALLBACK_EASING = "cubic-bezier(0.2, 0.9, 0.3, 1)";
const LANDING_WAIT_MS = 400;

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const host = window.viewerHost;
const photoUrl = (id: string) => `/e/${host.token}/photos/${id}`;

const viewer = byId<HTMLDialogElement>("viewer");
const stage = byId("stage");
const slidePrev = byId("slide-prev");
const full = byId<HTMLImageElement>("full");
const grid = byId("grid");
const deleteSheet = byId<HTMLDialogElement>("delete-sheet");
const viewerBar = byId("viewer-bar");
const commentsPanel = byId("comments-panel");
const commentsScrim = byId("comments-scrim");
const commentsBtn = byId("comments-btn");
const commentsBox = byId("comments");
const commentInput = byId<HTMLInputElement>("comment-input");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px)");
const canShareFiles = "canShare" in navigator && "share" in navigator && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] });

let current: HTMLElement | undefined;
let opener: HTMLElement | null = null;
let warmed: HTMLImageElement | null = null;

function figureOf(button: HTMLElement): HTMLElement {
  return button.closest("figure")!;
}

function buttonOf(figure: HTMLElement): HTMLElement {
  return figure.querySelector<HTMLElement>("button.open")!;
}

function neighbour(figure: HTMLElement, key: Sibling): HTMLElement | null {
  let f = figure[key] as HTMLElement | null;
  while (f && (f.hidden || f.tagName !== "FIGURE")) f = f[key] as HTMLElement | null;
  return f?.querySelector<HTMLElement>("button.open") ?? null;
}

// ---- Opening, closing and moving between photos

function warmAhead(figure: HTMLElement, key: Sibling) {
  const next = neighbour(figure, key);
  const target = next && neighbour(figureOf(next), key);
  if (!target) return;
  warmed = new Image();
  warmed.fetchPriority = "low";
  warmed.src = `${photoUrl(target.dataset.id!)}/display`;
}

function fillSlide(side: "prev" | "next", button: HTMLElement | null) {
  const slide = byId(`slide-${side}`);
  const img = byId<HTMLImageElement>(`${side}-img`);
  slide.hidden = !button;
  if (button) img.src = `${photoUrl(button.dataset.id!)}/display`;
  else img.removeAttribute("src");
}

const DISPLAY_RETRY_MS = 2000;
const DISPLAY_COPY_PX = 1600;

// Phones (coarse pointer) keep the display copy; pinch-zoom already fetches the original there.
function isStageBiggerThanDisplayCopy(): boolean {
  if (matchMedia("(pointer: coarse)").matches) return false;
  const longSide = Math.max(stage.clientWidth, stage.clientHeight) * devicePixelRatio;
  return longSide > DISPLAY_COPY_PX;
}

// The centre image changes source only once the new one is decoded; the placeholder covers the wait.
// If the display copy fails, the placeholder stays and it is tried once more, after a delay or when back online.
function swapFullWhenDecoded(id: string, src: string, retriesLeft = 1) {
  const loader = new Image();
  loader.fetchPriority = "high";
  loader.src = src;
  const swap = () => {
    if (current?.dataset.id !== id) return;
    full.src = src;
    byId("slide-full").classList.remove("loading");
    if (isStageBiggerThanDisplayCopy()) loadFullSize();
  };
  const retry = () => {
    if (retriesLeft === 0) return;
    let isRetried = false;
    const retryOnce = () => {
      if (isRetried) return;
      isRetried = true;
      window.removeEventListener("online", retryOnce);
      if (current?.dataset.id === id) swapFullWhenDecoded(id, src, retriesLeft - 1);
    };
    window.addEventListener("online", retryOnce);
    setTimeout(retryOnce, DISPLAY_RETRY_MS);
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

function show(button: HTMLElement | null, step: -1 | 0 | 1 = 0) {
  if (!button) return;
  land();
  const isGoingBack = !!current && !!(button.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING);
  current = button;
  const id = button.dataset.id!;
  const thumb = button.querySelector("img")!;
  const fullSlide = byId("slide-full");
  resetZoom();
  const placeholder = byId<HTMLImageElement>("placeholder");
  placeholder.src = thumb.src;
  const width = Number(button.dataset.w);
  const height = Number(button.dataset.h);
  const isSized = width > 0 && height > 0;
  placeholder.classList.toggle("sized", isSized);
  if (isSized) {
    placeholder.style.setProperty("--ar", `${width} / ${height}`);
    placeholder.style.setProperty("--ar-num", String(width / height));
  }
  fullSlide.classList.add("loading");
  full.alt = thumb.alt;
  swapFullWhenDecoded(id, `${photoUrl(id)}/display`);
  byId("who").textContent = button.dataset.name!;
  byId("when").textContent = recentTime(Number(button.dataset.taken ?? button.dataset.at), Date.now());
  const figure = figureOf(button);
  if (step === 0) countPosition(figure);
  else place += step;
  byId("position").textContent = place > 0 ? `${place} of ${totalShown}` : "";
  byId("delete").hidden = !host.isHost && figure.dataset.mine !== "1";
  showReport(figure);
  const saveLink = byId<HTMLAnchorElement>("download");
  saveLink.href = `${photoUrl(id)}/original`;
  saveLink.download = button.dataset.saveName ?? "";
  const before = neighbour(figure, "previousElementSibling");
  const after = neighbour(figure, "nextElementSibling");
  byId("prev").hidden = !before;
  byId("next").hidden = !after;
  fillSlide("prev", before);
  fillSlide("next", after);
  warmAhead(figure, isGoingBack ? "previousElementSibling" : "nextElementSibling");
  const isNearEnd = !after || !neighbour(figureOf(after), "nextElementSibling");
  if (isNearEnd && host.unloaded() > 0) {
    host.loadMore().then(() => {
      if (current !== button) return;
      const more = neighbour(figure, "nextElementSibling");
      byId("next").hidden = !more;
      fillSlide("next", more);
    });
  }
  if (viewer.open) centerStage();
  syncLike();
  syncStar();
  commentsBox.replaceChildren();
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
const chrome = viewer.querySelector<HTMLElement>(".col")!;
const canSpring = CSS.supports("transition-timing-function", "linear(0, 1)");

let flight: Animation | null = null;
let fades: Animation[] = [];
let flyingTile: HTMLElement | null = null;
let closing = false;

function aspectOf(button: HTMLElement): number {
  const width = Number(button.dataset.w);
  const height = Number(button.dataset.h);
  if (width > 0 && height > 0) return width / height;
  const thumb = button.querySelector("img")!;
  return thumb.naturalWidth > 0 ? thumb.naturalWidth / thumb.naturalHeight : 1;
}

function restingPhoto(): Rect {
  return containRect(aspectOf(current!), slideFull.getBoundingClientRect());
}

function zoomedPhoto(): Rect {
  const box = restingPhoto();
  const width = box.width * zoom.scale;
  const height = box.height * zoom.scale;
  return { x: box.x + (box.width - width) / 2 + zoom.x, y: box.y + (box.height - height) / 2 + zoom.y, width, height };
}

function shownSource(): string {
  const isFullShown = !slideFull.classList.contains("loading") && full.currentSrc !== "";
  return isFullShown ? full.currentSrc : current!.querySelector("img")!.currentSrc;
}

function tileOnScreen(button: HTMLElement | undefined): HTMLImageElement | null {
  const img = button?.querySelector("img");
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  const box = img.getBoundingClientRect();
  const isOnScreen = box.width > 0 && box.bottom > 0 && box.top < innerHeight;
  return isOnScreen ? img : null;
}

function bringTileIntoView(button: HTMLElement) {
  const img = button.querySelector("img")!;
  const headerBottom = document.getElementById("top")?.getBoundingClientRect().bottom ?? 0;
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
  const motion = spring(speed);
  flight = flyer.animate([from, poseCss(pose)], { duration: motion.durationMs, easing: canSpring ? motion.easing : FALLBACK_EASING, fill: "both" });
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
  opener = button;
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
let touched: HTMLImageElement | null = null;
grid.addEventListener("pointerdown", (e) => {
  const button = (e.target as HTMLElement).closest<HTMLElement>("button.open");
  const isSelecting = document.body.classList.contains("selecting");
  if (!button || isSelecting) return;
  touched = new Image();
  touched.src = `${photoUrl(button.dataset.id!)}/display`;
}, { passive: true });

document.addEventListener("open-photo", (e) => openViewer((e as CustomEvent<HTMLElement>).detail));
window.addEventListener("popstate", () => {
  if (!history.state?.viewer) closeViewer();
});
viewer.addEventListener("close", () => {
  if (history.state?.viewer) history.back();
});
viewer.addEventListener("close", () => {
  land();
  viewer.style.removeProperty("--fade");
  for (const img of [full, byId("prev-img"), byId("next-img")]) img.removeAttribute("src");
  clearTimeout(barTimer);
  resetZoom();
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  opener?.focus({ preventScroll: true });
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

// ---- Pinch to zoom and pan

let zoom = { scale: 1, x: 0, y: 0 };
let pinch: { distance: number; scale: number; x: number; y: number; mid: Point } | null = null;
let panStart: { touch: Point; x: number; y: number } | null = null;
let fullSizeFor = "";
let tapStart: Point | null = null;
let lastTap: (Point & { at: number }) | null = null;

function applyZoom() {
  const isZoomed = zoom.scale > 1;
  full.style.transform = isZoomed ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : "";
  stage.classList.toggle("zoomed", isZoomed);
  stage.dataset.zoom = String(zoom.scale);
}

function resetZoom() {
  zoom = { scale: 1, x: 0, y: 0 };
  pinch = null;
  panStart = null;
  fullSizeFor = "";
  applyZoom();
}

function clampPan(scale: number, x: number, y: number): Point {
  const maxX = (stage.clientWidth * (scale - 1)) / 2;
  const maxY = (stage.clientHeight * (scale - 1)) / 2;
  return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
}

function loadFullSize() {
  const id = current!.dataset.id!;
  if (fullSizeFor === id) return;
  fullSizeFor = id;
  const loader = new Image();
  loader.src = `${photoUrl(id)}/original`;
  loader.decode().then(
    () => {
      if (current?.dataset.id === id) full.src = loader.src;
    },
    () => {},
  );
}

function touchPoints(e: TouchEvent): [Point, Point] {
  const [a, b] = [e.touches[0]!, e.touches[1]!];
  return [
    { x: a.clientX, y: a.clientY },
    { x: b.clientX, y: b.clientY },
  ];
}

function fromStageCentre(p: Point): Point {
  const box = stage.getBoundingClientRect();
  return { x: p.x - (box.left + box.width / 2), y: p.y - (box.top + box.height / 2) };
}

stage.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length === 2) {
      const [a, b] = touchPoints(e);
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: zoom.scale, x: zoom.x, y: zoom.y, mid: fromStageCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
      panStart = null;
      drag = null;
      tapStart = null;
      lastTap = null;
      return;
    }
    const isPanning = e.touches.length === 1 && zoom.scale > 1;
    const t = e.touches[0]!;
    tapStart = { x: t.clientX, y: t.clientY };
    panStart = isPanning ? { touch: { x: t.clientX, y: t.clientY }, x: zoom.x, y: zoom.y } : null;
  },
  { passive: true },
);

stage.addEventListener(
  "touchmove",
  (e) => {
    if (pinch && e.touches.length === 2) {
      e.preventDefault();
      const [a, b] = touchPoints(e);
      const scale = Math.min(MAX_ZOOM, Math.max(1, (pinch.scale * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.distance));
      const mid = fromStageCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const ratio = scale / pinch.scale;
      const pan = clampPan(scale, mid.x - (pinch.mid.x - pinch.x) * ratio, mid.y - (pinch.mid.y - pinch.y) * ratio);
      zoom = { scale, ...pan };
      applyZoom();
      if (scale > FULL_SIZE_ZOOM) loadFullSize();
      return;
    }
    if (!panStart || e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0]!;
    const pan = clampPan(zoom.scale, panStart.x + t.clientX - panStart.touch.x, panStart.y + t.clientY - panStart.touch.y);
    zoom = { scale: zoom.scale, ...pan };
    applyZoom();
  },
  { passive: false },
);

function toggleZoomAt(p: Point) {
  if (zoom.scale > 1) {
    resetZoom();
    return;
  }
  const spot = fromStageCentre(p);
  const pan = clampPan(DOUBLE_TAP_ZOOM, spot.x * (1 - DOUBLE_TAP_ZOOM), spot.y * (1 - DOUBLE_TAP_ZOOM));
  zoom = { scale: DOUBLE_TAP_ZOOM, ...pan };
  applyZoom();
  loadFullSize();
}

function endTouch(e: TouchEvent) {
  pinch = null;
  panStart = null;
  const t = e.changedTouches[0]!;
  const isSingleTap = e.type === "touchend" && e.touches.length === 0 && tapStart !== null && Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) < TAP_SLOP;
  const previous = lastTap;
  tapStart = null;
  lastTap = null;
  if (isSingleTap) {
    const isDoubleTap = previous !== null && e.timeStamp - previous.at < DOUBLE_TAP_MS && Math.hypot(t.clientX - previous.x, t.clientY - previous.y) < DOUBLE_TAP_DISTANCE;
    if (isDoubleTap) toggleZoomAt({ x: t.clientX, y: t.clientY });
    else lastTap = { x: t.clientX, y: t.clientY, at: e.timeStamp };
  }
  if (e.touches.length === 0 && zoom.scale < ZOOM_SNAP_BACK) resetZoom();
}
stage.addEventListener("touchend", endTouch);
stage.addEventListener("touchcancel", endTouch);

let drag: { start: Point; photo: Rect; active: boolean; samples: Sample[] } | null = null;
stage.addEventListener("pointerdown", (e) => {
  const isFlightMoving = flight?.playState === "running";
  const isBusy = zoom.scale > 1 || isFlightMoving || closing;
  if (!e.isPrimary || isBusy) return;
  drag = { start: { x: e.clientX, y: e.clientY }, photo: restingPhoto(), active: false, samples: [] };
});
stage.addEventListener("pointermove", (e) => {
  if (!drag || pinch) return;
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

// ---- The info bar that fades away

let barTimer: ReturnType<typeof setTimeout> | undefined;
let barHovered = false;
function revealBar() {
  viewer.classList.remove("bar-away");
  viewerBar.classList.remove("away");
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    const hasFocus = viewerBar.contains(document.activeElement) || commentsPanel.contains(document.activeElement);
    if (barHovered || hasFocus || deleteSheet.open || commentsOpen()) {
      revealBar();
      return;
    }
    viewer.classList.add("bar-away");
    viewerBar.classList.add("away");
  }, BAR_HIDE_MS);
}
viewerBar.addEventListener("pointerenter", () => {
  barHovered = true;
  revealBar();
});
viewerBar.addEventListener("pointerleave", () => {
  barHovered = false;
  revealBar();
});
for (const part of [viewerBar, commentsPanel]) {
  part.addEventListener("focusin", revealBar);
  part.addEventListener("focusout", revealBar);
}
commentsBox.addEventListener("scroll", revealBar);
viewerBar.addEventListener("click", revealBar);
viewer.addEventListener("keydown", (e) => {
  if (deleteSheet.open || likersSheet.open || (e.target as HTMLElement).matches("input")) return;
  if (e.key === "ArrowRight") byId("next").click();
  else if (e.key === "ArrowLeft") byId("prev").click();
  else return;
  revealBar();
});

// ---- Comments

const commentCache = new Map<string, Comment[]>();
const commentsUrl = (id: string) => `${photoUrl(id)}/comments`;

function showCommentCount(n: number) {
  byId("comment-count").textContent = String(n);
  byId("comments-btn-count").textContent = String(n);
  commentsBtn.setAttribute("aria-label", `Comments, ${n}`);
}

function setCommentCount(n: number) {
  figureOf(current!).dataset.comments = String(n);
  showCommentCount(n);
}

async function loadComments() {
  const id = current!.dataset.id!;
  if (!commentCache.has(id)) {
    const res = await fetch(commentsUrl(id));
    if (!res.ok) return;
    commentCache.set(id, ((await res.json()) as { comments: Comment[] }).comments);
  }
  if (current!.dataset.id !== id) return;
  const comments = commentCache.get(id)!;
  commentsBox.replaceChildren(...comments.map((c) => commentRow(id, c)));
  setCommentCount(comments.length);
}

function commentRow(photoId: string, c: Comment): HTMLElement {
  const row = document.createElement("div");
  row.className = "comment";
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = commentInitials(c.guest_name);
  const text = document.createElement("p");
  const by = document.createElement("span");
  by.className = "by";
  by.textContent = c.guest_name;
  text.append(by, document.createTextNode(c.body));
  row.append(avatar, text);
  if (c.created_at) {
    const when = document.createElement("time");
    when.dateTime = new Date(c.created_at).toISOString();
    when.textContent = recentTime(c.created_at, Date.now());
    row.append(when);
  }
  if (host.isHost) {
    const del = document.createElement("button");
    del.type = "button";
    del.className = "secondary";
    del.textContent = "Delete";
    del.setAttribute("aria-label", "Delete comment");
    del.addEventListener("click", async () => {
      const res = await fetch(`${commentsUrl(photoId)}/${c.id}/delete`, { method: "POST" });
      if (!res.ok) return;
      row.remove();
      const left = commentCache.get(photoId)!.filter((x) => x.id !== c.id);
      commentCache.set(photoId, left);
      if (current!.dataset.id === photoId) setCommentCount(left.length);
    });
    row.append(del);
  }
  return row;
}

function commentsOpen(): boolean {
  return commentsPanel.classList.contains("open");
}

function openComments() {
  commentsPanel.classList.add("open");
  commentsScrim.hidden = false;
  loadComments();
  commentInput.focus();
}

function closeComments() {
  if (!commentsOpen()) return;
  commentsPanel.classList.remove("open");
  commentsPanel.style.bottom = "";
  commentsScrim.hidden = true;
  commentsBtn.focus();
}

function placeCommentsAboveKeyboard() {
  const vv = window.visualViewport;
  const offset = vv && !wide.matches ? keyboardOffset(window.innerHeight, vv) : 0;
  commentsPanel.style.bottom = offset ? `${offset}px` : "";
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", placeCommentsAboveKeyboard);
  window.visualViewport.addEventListener("scroll", placeCommentsAboveKeyboard);
}

commentsBtn.addEventListener("click", openComments);
commentsScrim.addEventListener("click", closeComments);
byId("comments-close").addEventListener("click", closeComments);

let commentsStartY: number | null = null;
function endCommentsDrag(e: PointerEvent) {
  if (commentsStartY === null) return;
  const dy = e.clientY - commentsStartY;
  commentsStartY = null;
  if (e.type === "pointerup" && dy > SWIPE_DISTANCE) {
    commentsPanel.style.transform = "";
    closeComments();
    return;
  }
  commentsPanel.classList.add("springing");
  commentsPanel.style.transform = "";
  setTimeout(() => commentsPanel.classList.remove("springing"), SPRING_MS);
}
commentsPanel.addEventListener("pointerdown", (e) => {
  if (wide.matches) return;
  commentsPanel.classList.remove("springing");
  commentsStartY = e.clientY;
});
// On window, so a mouse drag that leaves the panel still moves and ends it.
window.addEventListener("pointermove", (e) => {
  if (commentsStartY === null) return;
  const dy = e.clientY - commentsStartY;
  commentsPanel.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
});
window.addEventListener("pointerup", endCommentsDrag);
window.addEventListener("pointercancel", endCommentsDrag);
commentsPanel.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || wide.matches) return;
  const stops = [...commentsPanel.querySelectorAll<HTMLElement>("input, button")].filter((el) => !(el as HTMLButtonElement).disabled);
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});
wide.addEventListener("change", () => {
  if (!wide.matches) return;
  commentsPanel.classList.remove("open");
  commentsScrim.hidden = true;
  if (current && viewer.open) loadComments();
});

function updateCommentCount() {
  const length = commentInput.value.length;
  const count = byId("comment-chars");
  count.hidden = length < commentInput.maxLength - COMMENT_COUNT_WARNING;
  count.textContent = `${length} / ${commentInput.maxLength}`;
}
commentInput.addEventListener("input", updateCommentCount);

const commentForm = byId<HTMLFormElement>("comment-form");
commentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!host.guest()) {
    host.askName("What’s your name?", () => commentForm.requestSubmit());
    return;
  }
  const id = current!.dataset.id!;
  const button = commentForm.querySelector("button")!;
  if (button.disabled) return;
  const idleLabel = button.textContent;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = "Posting…";
  let res: Response | null = null;
  try {
    res = await fetch(commentsUrl(id), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: commentInput.value }) });
  } catch {
    res = null;
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = idleLabel;
  }
  if (!res || !res.ok) {
    host.showToast("Couldn’t post the comment.");
    return;
  }
  commentInput.value = "";
  updateCommentCount();
  const posted = (await res.json()) as Comment;
  commentCache.get(id)?.push(posted);
  if (current!.dataset.id === id) {
    commentsBox.append(commentRow(id, posted));
    setCommentCount(commentsBox.children.length);
  }
});

// ---- Likes and highlights

function syncLike() {
  const src = figureOf(current!).querySelector<HTMLElement>("button.like")!;
  const dst = byId("like-full");
  dst.setAttribute("aria-pressed", src.getAttribute("aria-pressed")!);
  const count = src.querySelector(".n")!.textContent!;
  dst.querySelector(".n")!.textContent = count;
  byId("like-label").textContent = count === "1" ? "Like" : "Likes";
}

function syncStar() {
  const dst = document.getElementById("star-full");
  if (!dst) return;
  const starred = figureOf(current!).dataset.starred === "1";
  dst.setAttribute("aria-pressed", String(starred));
}

const HIGHLIGHT_NOTE_KEY = `highlight-note-${host.token}`;
function announceFirstHighlight() {
  if (localStorage.getItem(HIGHLIGHT_NOTE_KEY)) return;
  localStorage.setItem(HIGHLIGHT_NOTE_KEY, "1");
  const note = byId("highlight-note");
  note.textContent = "Added to Highlights. Everyone at the event can see these.";
  note.classList.add("show");
  setTimeout(() => note.classList.remove("show"), HIGHLIGHT_NOTE_MS);
}

function isCurrent(figure: HTMLElement): boolean {
  return !!current && figureOf(current) === figure;
}

async function toggleStar(figure: HTMLElement) {
  const button = figure.querySelector<HTMLElement>("button.star")!;
  const id = buttonOf(figure).dataset.id!;
  const starred = figure.dataset.starred !== "1";
  const res = await fetch(`${photoUrl(id)}/star`, { method: starred ? "POST" : "DELETE" });
  if (!res.ok) return;
  if (starred) figure.dataset.starred = "1";
  else delete figure.dataset.starred;
  button.setAttribute("aria-pressed", String(starred));
  if (starred) announceFirstHighlight();
  if (isCurrent(figure)) syncStar();
  if (host.activeAlbum() === "starred") figure.hidden = !starred;
  host.starChanged();
}

const LIKE_FORMAT = new Intl.NumberFormat("en");
const likesInFlight = new Set<string>();
async function toggleLike(figure: HTMLElement) {
  if (!host.guest()) {
    host.askName("What’s your name?", () => toggleLike(figure));
    return;
  }
  const button = figure.querySelector<HTMLElement>("button.like")!;
  const id = buttonOf(figure).dataset.id!;
  if (likesInFlight.has(id)) return;
  const countEl = button.querySelector(".n")!;
  const wasLiked = button.getAttribute("aria-pressed") === "true";
  const oldCount = countEl.textContent!;
  const showLike = (isLiked: boolean, count: string) => {
    button.setAttribute("aria-pressed", String(isLiked));
    countEl.textContent = count;
    host.setLikeLabel(figure);
    if (isCurrent(figure)) syncLike();
  };
  showLike(!wasLiked, LIKE_FORMAT.format(Math.max(0, Number(oldCount.replace(/,/g, "")) + (wasLiked ? -1 : 1))));
  likesInFlight.add(id);
  try {
    const res = await fetch(`${photoUrl(id)}/like`, { method: wasLiked ? "DELETE" : "POST" });
    if (!res.ok) {
      showLike(wasLiked, oldCount);
      return;
    }
    const data = (await res.json()) as { liked: boolean; count: number };
    showLike(data.liked, LIKE_FORMAT.format(data.count));
  } catch {
    showLike(wasLiked, oldCount);
  } finally {
    likesInFlight.delete(id);
  }
}

document.addEventListener("like-photo", (e) => toggleLike((e as CustomEvent<HTMLElement>).detail));
document.addEventListener("star-photo", (e) => toggleStar((e as CustomEvent<HTMLElement>).detail));
document.getElementById("star-full")?.addEventListener("click", () => toggleStar(figureOf(current!)));
const likersSheet = byId<HTMLDialogElement>("likers-sheet");
async function showLikers() {
  const count = byId("like-full").querySelector(".n")!.textContent;
  if (count === "0") return;
  const res = await fetch(`${photoUrl(current!.dataset.id!)}/like`);
  if (!res.ok) return;
  const { names } = (await res.json()) as { names: string[] };
  byId("likers").replaceChildren(
    ...names.map((name) => {
      const item = document.createElement("li");
      item.textContent = name;
      return item;
    }),
  );
  if (!likersSheet.open) likersSheet.showModal();
}
byId("likers-close").addEventListener("click", () => likersSheet.close());
likersSheet.addEventListener("click", (e) => {
  if (e.target === likersSheet) likersSheet.close();
});
byId("like-full").addEventListener("click", (e) => {
  const tappedCount = (e.target as HTMLElement).closest(".n") !== null;
  if (tappedCount) showLikers();
  else toggleLike(figureOf(current!));
});

// ---- Download

const downloadLink = byId<HTMLAnchorElement>("download");
let isSavingPhoto = false;
let startedFetch: { url: string; response: Promise<Response> } | null = null;

// Safari drops the tap's permission for the share sheet if the original takes too long, so start early.
function fetchOriginal(url: string) {
  if (startedFetch?.url === url) return startedFetch.response;
  const response = fetch(url);
  response.catch(() => {});
  startedFetch = { url, response };
  return response;
}

downloadLink.addEventListener("pointerdown", () => {
  if (!canShareFiles || isSavingPhoto) return;
  fetchOriginal(downloadLink.href);
});

downloadLink.addEventListener("click", async (e) => {
  if (!canShareFiles) return;
  e.preventDefault();
  if (isSavingPhoto) return;
  isSavingPhoto = true;
  downloadLink.setAttribute("aria-busy", "true");
  downloadLink.classList.add("busy");
  const url = downloadLink.href;
  try {
    const response = await fetchOriginal(url);
    if (!response.ok) throw new Error("fetch failed");
    const blob = await response.blob();
    const fallbackName = `${current!.dataset.id!.slice(0, 8)}.${blob.type.split("/")[1] || "jpg"}`;
    const file = new File([blob], downloadLink.download || fallbackName, { type: blob.type });
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    window.location.href = `${url}?download=1`;
  } finally {
    startedFetch = null;
    isSavingPhoto = false;
    downloadLink.removeAttribute("aria-busy");
    downloadLink.classList.remove("busy");
  }
});

// ---- Photo links

const PHOTO_HASH = "#photo-";

byId("copy-link").addEventListener("click", async () => {
  const link = `${location.origin}/e/${host.token}${PHOTO_HASH}${current!.dataset.id!}`;
  const isCopied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  host.showToast(isCopied ? "Link copied" : "Couldn’t copy the link.");
});

// A photo this guest can't see never reaches the grid, so an unknown id just leaves the grid showing.
async function openPhotoFromHash() {
  if (!location.hash.startsWith(PHOTO_HASH)) return;
  const id = location.hash.slice(PHOTO_HASH.length);
  history.replaceState(history.state, "", location.pathname + location.search);
  const findTile = () => [...grid.querySelectorAll<HTMLElement>("button.open")].find((b) => b.dataset.id === id);
  let tile = findTile();
  while (!tile && host.unloaded() > 0) {
    const before = host.unloaded();
    await host.loadMore();
    if (host.unloaded() === before) return;
    tile = findTile();
  }
  if (tile) openViewer(tile);
}
openPhotoFromHash();

// ---- Report to host

function showReport(figure: HTMLElement) {
  const button = document.getElementById("report") as HTMLButtonElement | null;
  if (!button) return;
  const isOthers = figure.dataset.mine !== "1" && figure.dataset.pending !== "1";
  const isReported = figure.dataset.reported === "1";
  button.hidden = !isOthers;
  button.disabled = isReported;
  const text = isReported ? "Reported" : "Report to host";
  button.querySelector(".label")!.textContent = text;
  button.setAttribute("aria-label", text);
}

document.getElementById("report")?.addEventListener("click", async () => {
  const figure = figureOf(current!);
  const res = await fetch(`${photoUrl(current!.dataset.id!)}/report`, { method: "POST" });
  if (!res.ok) {
    host.showToast("Couldn’t report the photo.");
    return;
  }
  figure.dataset.reported = "1";
  showReport(figure);
  host.showToast("Reported. The host will take a look.");
});

// ---- Cover
document.getElementById("use-as-cover")?.addEventListener("click", async (e) => {
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`${photoUrl(current!.dataset.id!)}/cover`, { method: "POST" }));
  host.showToast(res.ok ? "Cover photo set" : "Couldn’t set the cover photo.");
});

// ---- Add to album (host)
const albumSheet = document.getElementById("album-pick-sheet") as HTMLDialogElement | null;
if (albumSheet) {
  const list = byId("album-pick-list");
  const albumTabs = () => [...document.querySelectorAll<HTMLElement>("#tabs .tab[data-album]")].filter((t) => /^[0-9]+$/.test(t.dataset.album!));
  const fillAlbumList = () => {
    const figure = figureOf(current!);
    const tabs = albumTabs();
    byId("album-pick-empty").hidden = tabs.length > 0;
    list.replaceChildren(
      ...tabs.map((tab) => {
        const button = document.createElement("button");
        const isIn = figure.dataset.album === tab.dataset.album;
        button.type = "button";
        button.className = "secondary album-choice";
        button.dataset.album = tab.dataset.album;
        button.setAttribute("aria-pressed", String(isIn));
        button.textContent = (isIn ? "✓ " : "") + (tab.textContent ?? "").trim();
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
  };
  byId("add-to-album").addEventListener("click", () => {
    fillAlbumList();
    albumSheet.showModal();
  });
  byId("album-pick-close").addEventListener("click", () => albumSheet.close());
  albumSheet.addEventListener("click", (e) => {
    if (e.target === albumSheet) albumSheet.close();
  });
  list.addEventListener("click", async (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button.album-choice");
    if (!button) return;
    const figure = figureOf(current!);
    const isIn = figure.dataset.album === button.dataset.album;
    const album = isIn ? null : Number(button.dataset.album);
    const res = await whileBusy(button, () =>
      fetch(`${photoUrl(current!.dataset.id!)}/album`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ album }) }),
    );
    if (!res.ok) {
      host.showToast("Couldn’t change the album.");
      return;
    }
    figure.dataset.album = album === null ? "" : String(album);
    albumSheet.close();
    host.showToast(album === null ? "Removed from album" : "Added to album");
  });
}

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
byId<HTMLButtonElement>("delete-confirm").addEventListener("click", async (e) => {
  const button = e.currentTarget as HTMLButtonElement;
  const res = await whileBusy(button, () => fetch(`${photoUrl(current!.dataset.id!)}/delete`, { method: "POST" }));
  if (!res.ok) {
    host.showToast("Couldn’t delete the photo.");
    return;
  }
  const figure = figureOf(current!);
  opener = neighbour(figure, "nextElementSibling") || neighbour(figure, "previousElementSibling") || byId("add");
  figure.remove();
  deleteSheet.close();
  viewer.close();
  host.photoDeleted();
});
