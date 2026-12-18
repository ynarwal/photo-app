import type { Motion } from "../_flight";

const FALLBACK_EASING = "cubic-bezier(0.2, 0.9, 0.3, 1)";
const canFollowCurve = CSS.supports("transition-timing-function", "linear(0, 1)");

export function timingOf({ easing, durationMs }: Motion): KeyframeAnimationOptions {
  return { duration: durationMs, easing: canFollowCurve ? easing : FALLBACK_EASING };
}
