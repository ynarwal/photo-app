// Geometry and spring for the viewer's photo flying between its grid tile and the stage.
// A pose moves, scales and clips a photo-shaped element resting at `photo` so it shows `target`, cropped like a cover tile.

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Sample = Point & { t: number };
export type Motion = { easing: string; durationMs: number };
export type Pose = { x: number; y: number; scale: number; insetX: number; insetY: number };

const RESPONSE_S = 0.4;
const DAMPING = 0.86;
const SETTLED = 0.002;
const EASING_STEP_MS = 10;
const MAX_SPEED = 8;
const FLING_WINDOW_MS = 100;

const NATURAL_FREQUENCY = (2 * Math.PI) / RESPONSE_S;
const DECAY_RATE = DAMPING * NATURAL_FREQUENCY;
const RING_FREQUENCY = NATURAL_FREQUENCY * Math.sqrt(1 - DAMPING ** 2);

export const REST: Pose = { x: 0, y: 0, scale: 1, insetX: 0, insetY: 0 };

export function containRect(aspect: number, box: Rect): Rect {
  const width = Math.min(box.width, box.height * aspect);
  const height = width / aspect;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function centreOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

export function poseFor(photo: Rect, target: Rect): Pose {
  const scale = Math.max(target.width / photo.width, target.height / photo.height);
  const from = centreOf(photo);
  const to = centreOf(target);
  return {
    x: to.x - from.x,
    y: to.y - from.y,
    scale,
    insetX: (photo.width - target.width / scale) / 2,
    insetY: (photo.height - target.height / scale) / 2,
  };
}

// The whole photo, shrunk to `scale`, with the point first grabbed kept under the finger.
export function dragPose(photo: Rect, grab: Point, moved: Point, scale: number): Pose {
  const centre = centreOf(photo);
  return {
    x: moved.x + (grab.x - centre.x) * (1 - scale),
    y: moved.y + (grab.y - centre.y) * (1 - scale),
    scale,
    insetX: 0,
    insetY: 0,
  };
}

export function poseCss(pose: Pose): { transform: string; clipPath: string } {
  return {
    transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})`,
    clipPath: `inset(${pose.insetY}px ${pose.insetX}px)`,
  };
}

// How fast a flight from `from` to `to` starts, in flight lengths per second, when the finger leaves at `fling` px/s.
export function progressSpeed(fling: Point, from: Point, to: Point): number {
  const travel = { x: to.x - from.x, y: to.y - from.y };
  const lengthSquared = travel.x ** 2 + travel.y ** 2;
  if (lengthSquared < 1) return 0;
  return (fling.x * travel.x + fling.y * travel.y) / lengthSquared;
}

export function fling(samples: Sample[]): Point {
  const last = samples.at(-1);
  if (!last) return { x: 0, y: 0 };
  const first = samples.find((s) => last.t - s.t <= FLING_WINDOW_MS)!;
  const seconds = (last.t - first.t) / 1000;
  if (seconds <= 0) return { x: 0, y: 0 };
  return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
}

// How far a damped spring has gone from 0 towards 1 after `ms`, starting at `speed` flight lengths per second.
export function springProgress(speed: number, ms: number): number {
  const t = ms / 1000;
  const sway = (DECAY_RATE - speed) / RING_FREQUENCY;
  const left = Math.exp(-DECAY_RATE * t) * (Math.cos(RING_FREQUENCY * t) + sway * Math.sin(RING_FREQUENCY * t));
  return 1 - left;
}

// The spring as a CSS linear() easing, lasting until it is within SETTLED of the end.
export function spring(speed: number): Motion {
  const clamped = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed));
  const sway = (DECAY_RATE - clamped) / RING_FREQUENCY;
  const durationMs = Math.ceil((1000 * Math.log(Math.hypot(1, sway) / SETTLED)) / DECAY_RATE);
  return { easing: linearEasing((ms) => springProgress(clamped, ms), durationMs), durationMs };
}

// Slowing to a stop like a flicked list, starting at `speed` flight lengths per second.
export function glide(speed: number): Motion {
  const durationMs = Math.ceil((1000 * Math.log(1 / SETTLED)) / speed);
  return { easing: linearEasing((ms) => 1 - Math.exp((-speed * ms) / 1000), durationMs), durationMs };
}

function linearEasing(progressAt: (ms: number) => number, durationMs: number): string {
  const steps = Math.ceil(durationMs / EASING_STEP_MS);
  const points: number[] = [];
  for (let i = 0; i < steps; i++) points.push(Number(progressAt((i * durationMs) / steps).toFixed(4)));
  points.push(1);
  return `linear(${points.join(", ")})`;
}
