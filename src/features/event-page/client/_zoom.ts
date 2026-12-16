import type { Point } from "./_flight";

export type Size = { width: number; height: number };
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

export function clampPan(scale: number, x: number, y: number, stage: Size): Point {
  const maxX = (stage.width * (scale - 1)) / 2;
  const maxY = (stage.height * (scale - 1)) / 2;
  return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
}

export function pinchZoom(start: PinchStart, distance: number, mid: Point, stage: Size): Zoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, (start.scale * distance) / start.distance));
  const ratio = scale / start.scale;
  const pan = clampPan(scale, mid.x - (start.mid.x - start.x) * ratio, mid.y - (start.mid.y - start.y) * ratio, stage);
  return { scale, ...pan };
}

export function panZoom(zoom: Zoom, panStart: Point & { touch: Point }, touch: Point, stage: Size): Zoom {
  const pan = clampPan(zoom.scale, panStart.x + touch.x - panStart.touch.x, panStart.y + touch.y - panStart.touch.y, stage);
  return { scale: zoom.scale, ...pan };
}

export function doubleTapZoom(spot: Point, stage: Size): Zoom {
  const pan = clampPan(DOUBLE_TAP_ZOOM, spot.x * (1 - DOUBLE_TAP_ZOOM), spot.y * (1 - DOUBLE_TAP_ZOOM), stage);
  return { scale: DOUBLE_TAP_ZOOM, ...pan };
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
