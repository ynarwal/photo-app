import type { Point } from "../_flight";

type ZoomHost = {
  stage: HTMLElement;
  full: HTMLImageElement;
  current(): HTMLElement | undefined;
  photoUrl(id: string): string;
  cancelDrag(): void;
};

const MAX_ZOOM = 4;
const FULL_SIZE_ZOOM = 1.5;
const ZOOM_SNAP_BACK = 1.05;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 40;
const TAP_SLOP = 10;

export function setUpZoom({ stage, full, current, photoUrl, cancelDrag }: ZoomHost) {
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

  return {
    zoomNow: () => zoom,
    isPinching: () => pinch !== null,
    resetZoom,
    loadFullSize,
  };
}
