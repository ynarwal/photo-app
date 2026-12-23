const DRAG_STARTS_AT_PX = 6;
const FLICK_PX_PER_MS = 0.4;
const FLICK_ENDS_AFTER_MS = 80;
const GLIDE_MS = 420;
const GLIDE_MS_PER_SIZE = 90;
const READOUT_SLIDE_PX = 72;
const NEARLY_WHOLE = 0.02;

export function clamp(n: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, n));
}

export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

export function easeOut(share: number): number {
  return 1 - (1 - share) ** 3;
}

// Position 0 is the first size, 1 the second, and 1.5 is halfway from the second to the third.
// Browsers round a scroll to whole pixels, so one that stops a hair away from a size is on it.
export function positionAtScroll(scrollLeft: number, step: number, last: number): number {
  const position = clamp(scrollLeft / step, 0, last);
  const nearest = Math.round(position);
  return Math.abs(position - nearest) < NEARLY_WHOLE ? nearest : position;
}

export type Drag = { startX: number; from: number; lastX: number; lastTime: number; speed: number; hasMoved: boolean };

export function startDrag(x: number, time: number, from: number): Drag {
  return { startX: x, from, lastX: x, lastTime: time, speed: 0, hasMoved: false };
}

export function moveDrag(drag: Drag, x: number, time: number): Drag {
  const hasMoved = drag.hasMoved || Math.abs(x - drag.startX) >= DRAG_STARTS_AT_PX;
  return { ...drag, hasMoved, speed: (x - drag.lastX) / Math.max(1, time - drag.lastTime), lastX: x, lastTime: time };
}

export function draggedTo({ startX, lastX, from }: Drag, step: number, last: number): number {
  return clamp(from - (lastX - startX) / step, 0, last);
}

// Letting go lands on the nearest size. A quick flick that hasn't reached another size moves one on.
export function settleAfterDrag({ from, speed, lastTime }: Drag, position: number, releasedAt: number, last: number): number {
  const nearest = Math.round(position);
  const isStillMoving = releasedAt - lastTime < FLICK_ENDS_AFTER_MS;
  const isFlick = isStillMoving && Math.abs(speed) > FLICK_PX_PER_MS && nearest === Math.round(from);
  return clamp(isFlick ? nearest - Math.sign(speed) : nearest, 0, last);
}

export type Glide = { from: number; to: number; startedAt: number; ms: number };

export function startGlide(from: number, to: number, startedAt: number): Glide {
  return { from, to, startedAt, ms: GLIDE_MS + Math.abs(to - from) * GLIDE_MS_PER_SIZE };
}

export function glideAt({ from, to, startedAt, ms }: Glide, now: number): { position: number; isDone: boolean } {
  const share = clamp((now - startedAt) / ms, 0, 1);
  return { position: mix(from, to, easeOut(share)), isDone: share === 1 };
}

export type Readout = { isShown: boolean; opacity: number; slide: number };

export function readoutAt(size: number, position: number): Readout {
  const away = size - position;
  return { isShown: Math.abs(away) < 0.5, opacity: clamp(1 - Math.abs(away) * 2, 0, 1), slide: clamp(away, -1, 1) * READOUT_SLIDE_PX };
}
