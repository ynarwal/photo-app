import type { Point } from "./_flight";

export type Size = { width: number; height: number };
export type Frame = { stage: Size; photo: Size };
export type Zoom = { scale: number; x: number; y: number };
export type PinchStart = { distance: number; scale: number; x: number; y: number; mid: Point };
export type Tap = Point & { at: number };

export const MAX_ZOOM = 4;
export const FULL_SIZE_ZOOM = 1.5;
export const ZOOM_SNAP_BACK = 1.05;
export const DOUBLE_TAP_ZOOM = 2.5;
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_DISTANCE = 40;
export const TAP_SLOP = 10;
export const SLIDE_S = 0.3;
const PAN_GIVE = 0.55;
const SCALE_GIVE = 0.4;

function panLimit(scale: number, { stage, photo }: Frame): Point {
  return {
    x: Math.max(0, (photo.width * scale - stage.width) / 2),
    y: Math.max(0, (photo.height * scale - stage.height) / 2),
  };
}

// Keeps the photo's edges at or outside the stage's, and centres it along a side where it is the smaller of the two.
export function clampPan(scale: number, x: number, y: number, frame: Frame): Point {
  const limit = panLimit(scale, frame);
  return { x: Math.min(limit.x, Math.max(-limit.x, x)), y: Math.min(limit.y, Math.max(-limit.y, y)) };
}

// Past its limit a photo follows the finger less and less, and never by more than `length`.
export function stretch(value: number, limit: number, length: number): number {
  const past = Math.abs(value) - limit;
  if (past <= 0) return value;
  return Math.sign(value) * (limit + length * (1 - 1 / ((past * PAN_GIVE) / length + 1)));
}

function stretchPan(scale: number, x: number, y: number, frame: Frame): Point {
  const limit = panLimit(scale, frame);
  return { x: stretch(x, limit.x, frame.stage.width), y: stretch(y, limit.y, frame.stage.height) };
}

function stretchScale(scale: number): number {
  const limit = Math.min(MAX_ZOOM, Math.max(1, scale));
  return limit * (scale / limit) ** SCALE_GIVE;
}

export function pinchZoom(start: PinchStart, distance: number, mid: Point, frame: Frame): Zoom {
  const scale = stretchScale((start.scale * distance) / start.distance);
  const ratio = scale / start.scale;
  const pan = stretchPan(scale, mid.x - (start.mid.x - start.x) * ratio, mid.y - (start.mid.y - start.y) * ratio, frame);
  return { scale, ...pan };
}

export function panZoom(zoom: Zoom, panStart: Point & { touch: Point }, touch: Point, frame: Frame): Zoom {
  const pan = stretchPan(zoom.scale, panStart.x + touch.x - panStart.touch.x, panStart.y + touch.y - panStart.touch.y, frame);
  return { scale: zoom.scale, ...pan };
}

export function doubleTapZoom(spot: Point, frame: Frame): Zoom {
  const pan = clampPan(DOUBLE_TAP_ZOOM, spot.x * (1 - DOUBLE_TAP_ZOOM), spot.y * (1 - DOUBLE_TAP_ZOOM), frame);
  return { scale: DOUBLE_TAP_ZOOM, ...pan };
}

// Where a zoom comes to rest at `scale` once the fingers lift, keeping the spot at `mid` still where the limits allow.
export function restingZoom(zoom: Zoom, scale: number, mid: Point, frame: Frame): Zoom {
  const restingScale = shouldSnapBack(scale) ? 1 : Math.min(MAX_ZOOM, scale);
  if (restingScale === zoom.scale) return { scale: restingScale, ...clampPan(restingScale, zoom.x, zoom.y, frame) };
  const ratio = restingScale / zoom.scale;
  return { scale: restingScale, ...clampPan(restingScale, mid.x - (mid.x - zoom.x) * ratio, mid.y - (mid.y - zoom.y) * ratio, frame) };
}

// Where a photo let go at `velocity` px/s would slide to.
export function slideZoom(zoom: Zoom, velocity: Point, frame: Frame): Zoom {
  return { scale: zoom.scale, ...clampPan(zoom.scale, zoom.x + velocity.x * SLIDE_S, zoom.y + velocity.y * SLIDE_S, frame) };
}

export function isSameZoom(a: Zoom, b: Zoom): boolean {
  return a.scale === b.scale && a.x === b.x && a.y === b.y;
}

export function needsFullSize(scale: number): boolean {
  return scale > FULL_SIZE_ZOOM;
}

export function shouldSnapBack(scale: number): boolean {
  return scale < ZOOM_SNAP_BACK;
}

export function isSingleTap(start: Point | null, end: Point): boolean {
  if (start === null) return false;
  return Math.hypot(end.x - start.x, end.y - start.y) < TAP_SLOP;
}

export function isDoubleTap(previous: Tap | null, point: Point, at: number): boolean {
  if (previous === null) return false;
  const isSoonEnough = at - previous.at < DOUBLE_TAP_MS;
  const isCloseEnough = Math.hypot(point.x - previous.x, point.y - previous.y) < DOUBLE_TAP_DISTANCE;
  return isSoonEnough && isCloseEnough;
}
