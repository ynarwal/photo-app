// Whether the strip of photos has moved on to the next or previous one.

export type Strip = { scrollLeft: number; width: number; hasPrevious: boolean };
export type Moment = "touched" | "stopped";

const NEARLY_ARRIVED_SHARE = 0.3;

export function stripStep({ scrollLeft, width, hasPrevious }: Strip, moment: Moment): -1 | 0 | 1 {
  if (width === 0) return 0;
  const moved = scrollLeft - (hasPrevious ? width : 0);
  const slides = Math.round(moved / width);
  const distance = Math.abs(moved - slides * width);
  // A finger landing early cuts the end of the slide short, so a quick second swipe isn't lost.
  const isStillFarOff = moment === "touched" && distance > width * NEARLY_ARRIVED_SHARE;
  if (slides === 0 || isStillFarOff) return 0;
  return slides < 0 ? -1 : 1;
}

const DRAG_START = 10;
const DRAG_FAR_SHARE = 0.4;
const FLICK_SPEED = 300;

export type DragStart = "sideways" | "other" | "undecided";

export function dragStart({ x, y }: { x: number; y: number }): DragStart {
  if (Math.max(Math.abs(x), Math.abs(y)) < DRAG_START) return "undecided";
  return Math.abs(x) > Math.abs(y) ? "sideways" : "other";
}

// Which slide a drag that started outside the strip ends on. A finger moving left brings the next one.
export function dragStep({ moved, ms, width }: { moved: number; ms: number; width: number }): -1 | 0 | 1 {
  const isFar = Math.abs(moved) > width * DRAG_FAR_SHARE;
  const isFlick = Math.abs(moved) / Math.max(ms, 1) > FLICK_SPEED / 1000;
  if (!isFar && !isFlick) return 0;
  return moved < 0 ? 1 : -1;
}
