import type { Point } from "./_flight";

const CLOSE_DISTANCE = 120;
const START_DISTANCE = 10;
const FLICK_SPEED = 500;
const MIN_FADE = 0.2;
const FADE_RANGE = CLOSE_DISTANCE * 3;
const SHRINK = 0.4;

export function startsPull(moved: Point): boolean {
  const isMostlyDown = moved.y > Math.abs(moved.x);
  return moved.y > START_DISTANCE && isMostlyDown;
}

export function pullLook(moved: Point, screenHeight: number): { scale: number; fade: number } {
  const share = Math.min(1, Math.max(0, moved.y) / screenHeight);
  return { scale: 1 - SHRINK * share, fade: Math.max(MIN_FADE, 1 - moved.y / FADE_RANGE) };
}

// Far enough closes, unless the finger was on its way back up. A quick flick closes however short it was.
export function closesOnRelease({ pulledBy, speed }: { pulledBy: number; speed: number }): boolean {
  const isFlickDown = speed > FLICK_SPEED;
  const isPulledFar = pulledBy >= CLOSE_DISTANCE && speed > -FLICK_SPEED;
  return isFlickDown || isPulledFar;
}
