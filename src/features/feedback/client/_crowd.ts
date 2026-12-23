export type Point = { x: number; y: number };
export type Stage = { width: number; height: number; card: { left: number; top: number; width: number; height: number } };
export type Seat = { near: Point; away: Point; awayAngle: number };
export type Person = Point & { angle: number; stride: number };
export type Goal = Point & { angle: number };

export const PEOPLE = 29;
const FIRST_TO_COME = 3;
const LETTERS_PER_LISTENER = 4;

const PITCH = 40;
const JOSTLE = 14;
const FRONT_ROW = 32;
const BACK_ROW = 72;
const SIDE_ROOM = 90;
const SIDE_ROWS = 6;
const IN_VIEW_EVERY = 3;

const WALK_SPEED = 280;
const EASE_IN_PER_S = 4;
const TURN_PER_S = 8;
const HEADING_DISTANCE = 20;
const ARRIVED = 0.5;
const FACING_IT = 0.02;
const LONGEST_FRAME_MS = 50;

function scatter(index: number, salt: number): number {
  const wave = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}

export function personSize(index: number): number {
  const isChild = index % 7 === 4;
  return isChild ? 0.72 : 0.95 + scatter(index, 6) * 0.15;
}

function between(low: number, high: number, share: number): number {
  return low + Math.max(0, high - low) * share;
}

function row(center: number, length: number, offset: number): number[] {
  const count = Math.max(1, Math.floor(length / PITCH) - offset);
  const places = Array.from({ length: count }, (_, i) => center + (i - (count - 1) / 2) * PITCH);
  return places.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
}

function nearSpots({ width, card }: Stage): Point[] {
  const middle = card.left + card.width / 2;
  const right = card.left + card.width;
  const bottom = card.top + card.height;
  const hasSideRoom = card.left >= SIDE_ROOM && width - right >= SIDE_ROOM;
  const sideRows = hasSideRoom ? Math.min(SIDE_ROWS, Math.floor(card.height / PITCH)) : 0;
  const along = (y: number, length: number, offset: number) => row(middle, length, offset).map((x) => ({ x, y }));
  const sides = Array.from({ length: sideRows }, (_, i) => card.top + 16 + i * PITCH).flatMap((y) => [
    { x: card.left - FRONT_ROW, y },
    { x: right + FRONT_ROW, y },
  ]);
  const spots = [
    ...along(card.top - FRONT_ROW, card.width, 0),
    ...sides,
    ...along(card.top - BACK_ROW, card.width, 1),
  ];
  for (let below = 0; spots.length < PEOPLE; below++) spots.push(...along(bottom + FRONT_ROW + below * (BACK_ROW - FRONT_ROW), card.width, below % 2));
  return spots.slice(0, PEOPLE);
}

function awaySpot(index: number, near: Point, { width, height, card }: Stage): Point {
  const isLeft = near.x < card.left + card.width / 2;
  const isInView = index % IN_VIEW_EVERY === 0;
  const isBeside = near.x < card.left || near.x > card.left + card.width;
  const y = isBeside ? near.y + scatter(index, 1) * 60 : near.y < card.top ? between(24, card.top - BACK_ROW - 20, scatter(index, 1)) : between(near.y, height - 20, scatter(index, 1));
  if (!isInView) {
    const outside = 40 + scatter(index, 2) * 220;
    return { x: isLeft ? -outside : width + outside, y };
  }
  if (!isBeside) return { x: between(24, width - 24, scatter(index, 2)), y };
  const fromEdge = between(24, card.left - SIDE_ROOM, scatter(index, 2));
  return { x: isLeft ? fromEdge : width - fromEdge, y };
}

export function seats(stage: Stage): Seat[] {
  return nearSpots(stage).map((near, index) => ({
    near: { x: near.x + (scatter(index, 3) - 0.5) * JOSTLE, y: near.y + (scatter(index, 4) - 0.5) * JOSTLE },
    away: awaySpot(index, near, stage),
    awayAngle: (scatter(index, 5) - 0.5) * 2 * Math.PI,
  }));
}

export function listenerCount(letters: number, isWriting: boolean): number {
  if (letters === 0) return isWriting ? FIRST_TO_COME : 0;
  return Math.min(PEOPLE, FIRST_TO_COME + Math.ceil(letters / LETTERS_PER_LISTENER));
}

// 0 faces up the page and angles grow clockwise, as SVG's rotate does.
export function angleTowards(from: Point, to: Point): number {
  return Math.atan2(to.x - from.x, from.y - to.y);
}

export function angleTowardsCard(from: Point, { card }: Stage): number {
  const nearest = {
    x: Math.min(Math.max(from.x, card.left + 24), card.left + card.width - 24),
    y: Math.min(Math.max(from.y, card.top + 24), card.top + card.height - 24),
  };
  return angleTowards(from, nearest);
}

function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (2 * Math.PI);
  if (turn > Math.PI) return turn - 2 * Math.PI;
  return turn < -Math.PI ? turn + 2 * Math.PI : turn;
}

export function walk(person: Person, goal: Goal, elapsedMs: number, haste = 1): Person {
  const seconds = Math.min(elapsedMs, LONGEST_FRAME_MS) / 1000;
  const distance = Math.hypot(goal.x - person.x, goal.y - person.y);
  const stride = Math.min(distance, Math.min(distance * EASE_IN_PER_S, WALK_SPEED) * haste * seconds);
  const share = distance === 0 ? 0 : stride / distance;
  const lookAt = distance > HEADING_DISTANCE ? angleTowards(person, goal) : goal.angle;
  const turn = shortestTurn(person.angle, lookAt) * (1 - Math.exp(-TURN_PER_S * haste * seconds));
  return { x: person.x + (goal.x - person.x) * share, y: person.y + (goal.y - person.y) * share, angle: person.angle + turn, stride: person.stride + stride };
}

export function hasArrived(person: Person, goal: Goal): boolean {
  const isThere = Math.hypot(goal.x - person.x, goal.y - person.y) < ARRIVED;
  return isThere && Math.abs(shortestTurn(person.angle, goal.angle)) < FACING_IT;
}

const SENTENCE_END = /[.!?…]\s*$/;

export function finishesSentence(before: string, after: string): boolean {
  const isLonger = after.length > before.length;
  return isLonger && SENTENCE_END.test(after) && !SENTENCE_END.test(before);
}
