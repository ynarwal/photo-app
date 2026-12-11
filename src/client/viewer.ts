// Gestures and animations for the photo viewer. The event page script talks to this module with events on #viewer:
//   "viewer-center"     (in)  put the strip on the current photo
//   "viewer-transition" (in)  run a change with the tile <-> full photo animation
//   "viewer-step"       (out) the strip settled on a neighbour; detail is -1 or 1
//   "viewer-activity"   (out) a tap or swipe, so the controls should show
//   "viewer-close"      (out) a swipe down asked to close

const SETTLE_MS = 120;
const CLOSE_DRAG_DISTANCE = 120;
const CLOSE_DRAG_START = 10;
const MIN_FADE = 0.2;
const FADE_RANGE = CLOSE_DRAG_DISTANCE * 3;

export type TransitionDetail = {
  tile: HTMLElement | null;
  opening: boolean;
  change: () => void;
};

const viewer = document.getElementById("viewer")!;
const stage = document.getElementById("stage")!;
const slidePrev = document.getElementById("slide-prev")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function centerStage() {
  stage.scrollLeft = slidePrev.hidden ? 0 : stage.clientWidth;
}

let scrollTimer: ReturnType<typeof setTimeout> | undefined;
function settleStrip() {
  const width = stage.clientWidth;
  if (!width) return;
  const offset = slidePrev.hidden ? 0 : width;
  const moved = Math.round((stage.scrollLeft - offset) / width);
  if (moved === 0) return;
  viewer.dispatchEvent(new CustomEvent("viewer-step", { detail: moved < 0 ? -1 : 1 }));
}

viewer.addEventListener("viewer-center", centerStage);
stage.addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(settleStrip, SETTLE_MS);
});
stage.addEventListener("scrollend", () => {
  clearTimeout(scrollTimer);
  settleStrip();
});

let drag: { x: number; y: number; active: boolean } | null = null;
stage.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, active: false };
});
stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  const isDownward = dy > CLOSE_DRAG_START && dy > Math.abs(dx);
  if (!drag.active && isDownward) {
    drag.active = true;
    stage.setPointerCapture(e.pointerId);
  }
  if (!drag.active || reducedMotion.matches) return;
  stage.classList.remove("springing");
  stage.style.transform = `translateY(${Math.max(0, dy)}px)`;
  viewer.style.setProperty("--fade", String(Math.max(MIN_FADE, 1 - dy / FADE_RANGE)));
});

function endDrag(e: PointerEvent) {
  if (!drag) return;
  const wasActive = drag.active;
  const dy = e.clientY - drag.y;
  drag = null;
  if (!wasActive) {
    viewer.dispatchEvent(new Event("viewer-activity"));
    return;
  }
  stage.style.transform = "";
  viewer.style.removeProperty("--fade");
  const isClose = e.type === "pointerup" && dy >= CLOSE_DRAG_DISTANCE;
  if (isClose) viewer.dispatchEvent(new Event("viewer-close"));
  else stage.classList.add("springing");
}
stage.addEventListener("pointerup", endDrag);
stage.addEventListener("pointercancel", endDrag);

viewer.addEventListener("viewer-transition", (e) => {
  const { tile, opening, change } = (e as CustomEvent<TransitionDetail>).detail;
  const full = document.getElementById("full")!;
  if (!document.startViewTransition || reducedMotion.matches || !tile) {
    change();
    return;
  }
  const from = opening ? tile : full;
  const to = opening ? full : tile;
  from.style.viewTransitionName = "photo";
  document
    .startViewTransition(() => {
      from.style.viewTransitionName = "";
      to.style.viewTransitionName = "photo";
      change();
    })
    .finished.finally(() => {
      to.style.viewTransitionName = "";
    });
});
