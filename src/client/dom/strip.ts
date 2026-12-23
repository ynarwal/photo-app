import { type Moment, stripStep } from "../_strip";

type StripHost = { stage: HTMLElement; hasPrevious(): boolean; step(delta: -1 | 1): void };

const SETTLE_MS = 120;

export function setUpStrip({ stage, hasPrevious, step }: StripHost): void {
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let isFingerDown = false;

  function settle(moment: Moment): void {
    if (isFingerDown) return;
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
}
