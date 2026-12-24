import { fling, glide, type Motion, type Point, progressSpeed, type Sample, spring } from "../_flight";
import { doubleTapZoom, type Frame, isDoubleTap, isSameZoom, isSingleTap, needsFullSize, type PinchStart, panZoom, pinchZoom, restingZoom, type Size, slideZoom, type Tap, type Zoom } from "../_zoom";
import { timingOf } from "./motion";

type ZoomHost = {
  stage: HTMLElement;
  full: HTMLImageElement;
  reducedMotion: MediaQueryList;
  current(): HTMLElement | undefined;
  // A video can’t be zoomed.
  canZoom(): boolean;
  photoSize(): Size;
  originalUrl(id: string): string;
  cancelDrag(): void;
};

const WHOLE: Zoom = { scale: 1, x: 0, y: 0 };
const STILL: Point = { x: 0, y: 0 };
const zoomCss = (zoom: Zoom) => `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`;

export function setUpZoom({ stage, full, reducedMotion, current, canZoom, photoSize, originalUrl, cancelDrag }: ZoomHost) {
  let zoom = WHOLE;
  let moving: Animation | null = null;
  // The scale the photo settles at when the finger lifts. A finger that stops a moving photo doesn't change where its scale was heading.
  let restingScale = 1;
  let pinchMid = STILL;
  let samples: Sample[] = [];
  let pinch: PinchStart | null = null;
  let panStart: { touch: Point; x: number; y: number } | null = null;
  let fullSizeFor = "";
  let tapStart: Point | null = null;
  let lastTap: Tap | null = null;

  function applyZoom() {
    full.style.transform = isSameZoom(zoom, WHOLE) ? "" : zoomCss(zoom);
    stage.classList.toggle("zoomed", zoom.scale > 1);
    stage.dataset.zoom = String(zoom.scale);
  }

  function stopMoving() {
    moving?.cancel();
    moving = null;
  }

  // The zoom changes at once and the animation plays over it, so the rest of the viewer only ever sees where the photo is going.
  function moveTo(target: Zoom, motion: Motion) {
    const from = zoomCss(zoom);
    stopMoving();
    zoom = target;
    restingScale = target.scale;
    applyZoom();
    if (reducedMotion.matches) return;
    moving = full.animate({ transform: [from, zoomCss(target)] }, timingOf(motion));
  }

  function catchPhoto() {
    if (moving?.playState === "running") {
      const shown = new DOMMatrixReadOnly(getComputedStyle(full).transform);
      zoom = { scale: shown.a, x: shown.e, y: shown.f };
      cancelDrag();
    }
    stopMoving();
    applyZoom();
  }

  function letGo(velocity: Point) {
    const bounds = frame();
    const resting = restingZoom(zoom, restingScale, pinchMid, bounds);
    const target = reducedMotion.matches ? resting : slideZoom(resting, velocity, bounds);
    if (isSameZoom(zoom, target)) return;
    const speed = progressSpeed(velocity, zoom, target);
    const isSliding = isSameZoom(zoom, resting) && speed > 0;
    moveTo(target, isSliding ? glide(speed) : spring(speed));
  }

  function resetZoom() {
    stopMoving();
    zoom = WHOLE;
    restingScale = 1;
    pinch = null;
    panStart = null;
    fullSizeFor = "";
    applyZoom();
  }

  // Turning the phone changes the photo's size, so a zoomed photo would be left somewhere its limits don't allow.
  let stageWidth = 0;
  new ResizeObserver(() => {
    if (stage.clientWidth === stageWidth) return;
    stageWidth = stage.clientWidth;
    if (zoom.scale !== 1) resetZoom();
  }).observe(stage);

  function frame(): Frame {
    return { stage: { width: stage.clientWidth, height: stage.clientHeight }, photo: photoSize() };
  }

  function startPan(touch: Point) {
    panStart = { touch, x: zoom.x, y: zoom.y };
    samples = [];
  }

  function loadFullSize() {
    const id = current()!.dataset.id!;
    if (fullSizeFor === id) return;
    fullSizeFor = id;
    const loader = new Image();
    loader.src = originalUrl(id);
    loader.decode().then(
      () => {
        if (current()?.dataset.id !== id) return;
        full.decoding = "async";
        full.src = loader.src;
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
      catchPhoto();
      // The observer first runs when the viewer is drawn, and would take opening it for a turn.
      if (zoom.scale === 1) stageWidth = stage.clientWidth;
      if (e.touches.length === 2) {
        cancelDrag();
        if (!canZoom()) return;
        const [a, b] = touchPoints(e);
        pinchMid = fromStageCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: zoom.scale, x: zoom.x, y: zoom.y, mid: pinchMid };
        panStart = null;
        tapStart = null;
        lastTap = null;
        return;
      }
      const isPanning = e.touches.length === 1 && zoom.scale > 1;
      const t = e.touches[0]!;
      tapStart = { x: t.clientX, y: t.clientY };
      panStart = null;
      if (isPanning) startPan(tapStart);
    },
    { passive: true },
  );

  stage.addEventListener(
    "touchmove",
    (e) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = touchPoints(e);
        pinchMid = fromStageCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        zoom = pinchZoom(pinch, Math.hypot(a.x - b.x, a.y - b.y), pinchMid, frame());
        restingScale = zoom.scale;
        applyZoom();
        if (needsFullSize(zoom.scale)) loadFullSize();
        return;
      }
      if (!panStart || e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0]!;
      samples.push({ x: t.clientX, y: t.clientY, t: e.timeStamp });
      zoom = panZoom(zoom, panStart, { x: t.clientX, y: t.clientY }, frame());
      applyZoom();
    },
    { passive: false },
  );

  function toggleZoomAt(p: Point) {
    if (!canZoom()) return;
    if (zoom.scale > 1) {
      moveTo(WHOLE, spring(0));
      return;
    }
    moveTo(doubleTapZoom(fromStageCentre(p), frame()), spring(0));
    loadFullSize();
  }

  function endTouch(e: TouchEvent) {
    const t = e.changedTouches[0]!;
    const [left] = e.touches;
    const isPinchLeftWithOneFinger = pinch !== null && zoom.scale > 1;
    const wasPanning = panStart !== null;
    pinch = null;
    panStart = null;
    if (left && isPinchLeftWithOneFinger) {
      startPan({ x: left.clientX, y: left.clientY });
      return;
    }
    const isTouchEnd = e.type === "touchend" && e.touches.length === 0;
    const isTap = isTouchEnd && isSingleTap(tapStart, { x: t.clientX, y: t.clientY });
    const previous = lastTap;
    tapStart = null;
    lastTap = null;
    if (isTap && isDoubleTap(previous, { x: t.clientX, y: t.clientY }, e.timeStamp)) {
      toggleZoomAt({ x: t.clientX, y: t.clientY });
      return;
    }
    if (isTap) lastTap = { x: t.clientX, y: t.clientY, at: e.timeStamp };
    if (e.touches.length > 0) return;
    const isFlung = wasPanning && isTouchEnd && !isTap;
    letGo(isFlung ? fling([...samples, { x: t.clientX, y: t.clientY, t: e.timeStamp }]) : STILL);
  }
  stage.addEventListener("touchend", endTouch);
  stage.addEventListener("touchcancel", endTouch);

  return {
    zoomNow: () => zoom,
    resetZoom,
    loadFullSize,
  };
}
