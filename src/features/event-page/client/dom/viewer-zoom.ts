import type { Point } from "../_flight";
import { doubleTapZoom, isDoubleTap, isSingleTap, needsFullSize, type PinchStart, panZoom, pinchZoom, shouldSnapBack, type Tap, type Zoom } from "../_zoom";

type ZoomHost = {
  stage: HTMLElement;
  full: HTMLImageElement;
  current(): HTMLElement | undefined;
  photoUrl(id: string): string;
  cancelDrag(): void;
};

export function setUpZoom({ stage, full, current, photoUrl, cancelDrag }: ZoomHost) {
  let zoom: Zoom = { scale: 1, x: 0, y: 0 };
  let pinch: PinchStart | null = null;
  let panStart: { touch: Point; x: number; y: number } | null = null;
  let fullSizeFor = "";
  let tapStart: Point | null = null;
  let lastTap: Tap | null = null;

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

  function stageSize() {
    return { width: stage.clientWidth, height: stage.clientHeight };
  }

  function loadFullSize() {
    const id = current()!.dataset.id!;
    if (fullSizeFor === id) return;
    fullSizeFor = id;
    const loader = new Image();
    loader.src = `${photoUrl(id)}/original`;
    loader.decode().then(
      () => {
        if (current()?.dataset.id === id) full.src = loader.src;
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
        cancelDrag();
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
        const mid = fromStageCentre({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        zoom = pinchZoom(pinch, Math.hypot(a.x - b.x, a.y - b.y), mid, stageSize());
        applyZoom();
        if (needsFullSize(zoom.scale)) loadFullSize();
        return;
      }
      if (!panStart || e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0]!;
      zoom = panZoom(zoom, panStart, { x: t.clientX, y: t.clientY }, stageSize());
      applyZoom();
    },
    { passive: false },
  );

  function toggleZoomAt(p: Point) {
    if (zoom.scale > 1) {
      resetZoom();
      return;
    }
    zoom = doubleTapZoom(fromStageCentre(p), stageSize());
    applyZoom();
    loadFullSize();
  }

  function endTouch(e: TouchEvent) {
    pinch = null;
    panStart = null;
    const t = e.changedTouches[0]!;
    const isTouchEnd = e.type === "touchend" && e.touches.length === 0;
    const isTap = isTouchEnd && isSingleTap(tapStart, { x: t.clientX, y: t.clientY });
    const previous = lastTap;
    tapStart = null;
    lastTap = null;
    if (isTap) {
      if (isDoubleTap(previous, { x: t.clientX, y: t.clientY }, e.timeStamp)) toggleZoomAt({ x: t.clientX, y: t.clientY });
      else lastTap = { x: t.clientX, y: t.clientY, at: e.timeStamp };
    }
    if (e.touches.length === 0 && shouldSnapBack(zoom.scale)) resetZoom();
  }
  stage.addEventListener("touchend", endTouch);
  stage.addEventListener("touchcancel", endTouch);

  return {
    zoomNow: () => zoom,
    isPinching: () => pinch !== null,
    resetZoom,
    loadFullSize,
  };
}
