import type { Place } from "../formations";

export const TOUR_EVERY_MS = 4600;
export const SETTLE_SECONDS = 0.75;

const LONGEST_FRAME_SECONDS = 0.032;
const LIFT_REACH = 1.5;
const LIFT = 0.22;
const DROP_REACH = 4;

type Spring = { stiffness: number; damping: number };
const SLIDE: Spring = { stiffness: 120, damping: 17 };
const GROW: Spring = { stiffness: 150, damping: 20 };
const TURN: Spring = { stiffness: 110, damping: 16 };
const SQUASH_PER_SECOND = 14;
const STILL_BELOW = 0.4;

export type Moving = Place & { speed: { x: number; y: number; size: number; turn: number } };

export function atRest(place: Place): Moving {
  return { ...place, speed: { x: 0, y: 0, size: 0, turn: 0 } };
}

function pull(from: number, speed: number, to: number, seconds: number, { stiffness, damping }: Spring): { value: number; speed: number } {
  const faster = speed + ((to - from) * stiffness - speed * damping) * seconds;
  return { value: from + faster * seconds, speed: faster };
}

// One frame of a photo sliding to its place, turning the short way round.
export function slide(photo: Moving, to: Place, frameSeconds: number): Moving {
  const seconds = Math.min(LONGEST_FRAME_SECONDS, frameSeconds);
  const turnLeft = to.turn - photo.turn;
  const x = pull(photo.x, photo.speed.x, to.x, seconds, SLIDE);
  const y = pull(photo.y, photo.speed.y, to.y, seconds, SLIDE);
  const size = pull(photo.size, photo.speed.size, to.size, seconds, GROW);
  const turn = pull(photo.turn, photo.speed.turn, photo.turn + turnLeft - Math.round(turnLeft / 360) * 360, seconds, TURN);
  return {
    x: x.value,
    y: y.value,
    size: size.value,
    turn: turn.value,
    squash: photo.squash + (to.squash - photo.squash) * Math.min(1, seconds * SQUASH_PER_SECOND),
    speed: { x: x.speed, y: y.speed, size: size.speed, turn: turn.speed },
  };
}

// A frame is stamped with when it began, which can be just before the click it draws.
export function secondsSince(start: number, now: number): number {
  return Math.max(0, (now - start) / 1000);
}

export function isMoving({ speed }: Moving): boolean {
  return Math.abs(speed.x) + Math.abs(speed.y) + Math.abs(speed.size) > STILL_BELOW;
}

export type Point = { x: number; y: number };

// A photo grows a little as the pointer nears it, and never moves away from a click.
export function liftedSize({ x, y, size }: Place, pointer: Point | null): number {
  if (!pointer) return size;
  const reach = Math.max(9, size * LIFT_REACH);
  const nearness = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / reach);
  return size * (1 + nearness * LIFT);
}

export function isOnTable({ x, y }: Point, table: { width: number; height: number }): boolean {
  return x > -DROP_REACH && x < table.width + DROP_REACH && y > -DROP_REACH && y < table.height + DROP_REACH;
}

export function frameCount(photos: number): { digits: string; label: string } {
  return { digits: String(photos).padStart(3, "0"), label: photos === 1 ? "1 photo" : `${photos} photos` };
}

// The tour shows every kind once and ends on the one it started from.
export function tourStops<Stop>(stops: Stop[], first: Stop): Stop[] {
  const start = stops.indexOf(first);
  return [...stops.slice(start + 1), ...stops.slice(0, start + 1)];
}

export function shapeNews(name: string, photos: number): string {
  return `${name}: ${frameCount(photos).label} on the table and one gap.`;
}

export function filledNews(photos: number, isOwnPhoto: boolean): string {
  const news = `The photo filled the gap. ${frameCount(photos).label} on the table.`;
  return isOwnPhoto ? `${news} Yours stays on your device.` : news;
}
