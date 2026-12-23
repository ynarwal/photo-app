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
