import { dragStart, dragStep, type Moment, stripStep } from "../_strip";

type StripHost = {
  stage: HTMLElement;
  // Buttons that lie over or beside the strip, where a swipe may start too.
  handles: HTMLElement[];
  reducedMotion: MediaQueryList;
  hasPrevious(): boolean;
  step(delta: -1 | 1): void;
  onHandleDrag(): void;
};

const SETTLE_MS = 120;

export function setUpStrip({ stage, handles, reducedMotion, hasPrevious, step, onHandleDrag }: StripHost): void {
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let isFingerDown = false;

  function settle(moment: Moment): void {
    if (isFingerDown) return;
    stage.style.scrollSnapType = "";
    const delta = stripStep({ scrollLeft: stage.scrollLeft, width: stage.clientWidth, hasPrevious: hasPrevious() }, moment);
    if (delta !== 0) step(delta);
  }

  function settleSoon(): void {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => settle("stopped"), SETTLE_MS);
  }

  // Never step while the strip still slides: the browser's own animation can put it back, which looks like another swipe.
  stage.addEventListener("scroll", settleSoon);
  stage.addEventListener("scrollend", () => {
    clearTimeout(settleTimer);
    settle("stopped");
  });
  stage.addEventListener("pointerdown", (e) => {
    if (e.isPrimary && e.pointerType === "touch") settle("touched");
  });
  // Pointer events stop once the browser starts scrolling, so only touch events tell when the finger lifts.
  stage.addEventListener("touchstart", () => (isFingerDown = true), { passive: true });
  function onTouchEnd(e: TouchEvent): void {
    isFingerDown = e.touches.length > 0;
    if (!isFingerDown) settleSoon();
  }
  stage.addEventListener("touchend", onTouchEnd);
  stage.addEventListener("touchcancel", onTouchEnd);

  // The browser only scrolls the strip for a finger that lands on it, so a swipe that starts on a handle moves it here.
  function followFrom(handle: HTMLElement): void {
    let drag: { x: number; y: number; at: number; from: number; isSideways: boolean } | null = null;
    handle.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.pointerType !== "touch") return;
      drag = { x: e.clientX, y: e.clientY, at: e.timeStamp, from: stage.scrollLeft, isSideways: false };
    });
    handle.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const moved = { x: e.clientX - drag.x, y: e.clientY - drag.y };
      if (!drag.isSideways) {
        const start = dragStart(moved);
        if (start === "other") drag = null;
        if (start !== "sideways" || !drag) return;
        drag.isSideways = true;
        isFingerDown = true;
        stage.style.scrollSnapType = "none";
        onHandleDrag();
      }
      stage.scrollLeft = drag.from - moved.x;
    });
    const lift = (e: PointerEvent): void => {
      const ended = drag;
      drag = null;
      if (!ended?.isSideways) return;
      isFingerDown = false;
      const isLetGo = e.type === "pointerup";
      const slides = isLetGo ? dragStep({ moved: e.clientX - ended.x, ms: e.timeStamp - ended.at, width: stage.clientWidth }) : 0;
      stage.scrollTo({ left: ended.from + slides * stage.clientWidth, behavior: reducedMotion.matches ? "instant" : "smooth" });
      settleSoon();
    };
    handle.addEventListener("pointerup", lift);
    handle.addEventListener("pointercancel", lift);
  }
  handles.forEach(followFrom);
}
