import type { SampleKind } from "./sample-kinds";

// The landing page's photos lie on a table 110 wide and 100 high. `squash` narrows a photo that is turning away.
export type Place = { x: number; y: number; size: number; turn: number; squash: number };
export type Formation = { count: number; gap: number; at: (index: number, seconds: number) => Place };

export const TABLE = { width: 110, height: 100 };
export const AT_REST = 60;

const FULL_TURN = Math.PI * 2;
const CENTRE = 55;

const degrees = (radians: number) => (radians * 180) / Math.PI;
const clamp = (share: number) => Math.min(1, Math.max(0, share));
const easeOut = (share: number) => 1 - (1 - clamp(share)) ** 4;
const fading = (seconds: number, lasts: number) => Math.exp(-seconds / lasts);

function easeInOut(share: number): number {
  const at = clamp(share);
  return at < 0.5 ? 4 * at ** 3 : 1 - (2 - 2 * at) ** 3 / 2;
}

// A square photo looks the same a quarter turn on, so it never has to lie on its side.
function upright(turn: number): number {
  return turn - Math.round(turn / 90) * 90;
}

// Which row a photo is in, and its place along that row.
function seat(index: number, rows: readonly number[]): { row: number; place: number; count: number } {
  let place = index;
  for (const [row, count] of rows.entries()) {
    if (place < count) return { row, place, count };
    place -= count;
  }
  throw new RangeError(`There is no photo ${index} in rows of ${rows.join(", ")}`);
}

const RING = { radius: 27, photos: 12 };
function rings(index: number, seconds: number): Place {
  const isLeft = index < RING.photos;
  const direction = isLeft ? 1 : -1;
  const first = isLeft ? FULL_TURN / 12 : Math.PI - FULL_TURN / 12;
  const rest = first + ((index % RING.photos) / RING.photos) * FULL_TURN;
  const angle = rest - direction * (1 - easeInOut(seconds / 2.6)) * (FULL_TURN / 6);
  return {
    x: (isLeft ? 37 : 73) + Math.cos(angle) * RING.radius,
    y: 50 + Math.sin(angle) * RING.radius,
    size: 12.6,
    turn: upright(degrees(rest)) + degrees(angle - rest),
    squash: 1,
  };
}

const CAKE_ROWS = [9, 7, 5, 3] as const;
const CANDLES_ROW = 3;
function cake(index: number, seconds: number): Place {
  const { row, place, count } = seat(index, CAKE_ROWS);
  const across = place - (count - 1) / 2;
  if (row === CANDLES_ROW) {
    const flicker = Math.sin(seconds * 5 + place * 2) * 5 * fading(seconds, 2.4);
    return { x: CENTRE + across * 14, y: across === 0 ? 30 : 34, size: 10.8, turn: 45 + flicker, squash: 1 };
  }
  const hop = Math.max(0, Math.sin((seconds - place * 0.05) * 6)) * fading(seconds, 0.7) * 3;
  return { x: CENTRE + across * 11.6, y: 85 - row * 11.6 - hop, size: 11.2, turn: 0, squash: 1 };
}

const ROUTE_STEPS = 600;
const ROUTE_POINTS = Array.from({ length: ROUTE_STEPS + 1 }, (_, step) => {
  const share = step / ROUTE_STEPS;
  return { x: CENTRE - Math.cos(share * Math.PI * 3) * 41 * (1 - share * 0.08), y: 89 - share * 76 };
});

let routeLength = 0;
const ROUTE_DISTANCES = ROUTE_POINTS.map((point, step) => {
  const from = ROUTE_POINTS[step - 1] ?? point;
  routeLength += Math.hypot(point.x - from.x, point.y - from.y);
  return routeLength;
});

const ROUTE_PHOTOS = 21;
function route(index: number, seconds: number): Place {
  const share = (index / (ROUTE_PHOTOS - 1)) * easeOut(seconds / 2.2);
  const walked = share * routeLength;
  const step = ROUTE_DISTANCES.findIndex((distance) => distance >= walked);
  const { x, y } = ROUTE_POINTS.at(step) ?? { x: CENTRE, y: 50 };
  return { x, y, size: 11.4, turn: ((index * 37) % 13) - 6, squash: 1 };
}

const BALL_ROWS = [5, 7, 9, 7, 5] as const;
const BALL = { radius: 37, spins: 2, seconds: 3.4 };
function mirrorBall(index: number, seconds: number): Place {
  const { row, place, count } = seat(index, BALL_ROWS);
  const height = (row - 2) * 13;
  const spun = (place + 0.5) / count + easeInOut(seconds / BALL.seconds) * BALL.spins;
  const around = (spun % 1) * Math.PI;
  return {
    x: CENTRE - Math.cos(around) * Math.sqrt(BALL.radius ** 2 - height ** 2),
    y: 58 + height,
    size: 12.7,
    turn: 0,
    squash: Math.max(0.06, Math.sin(around)),
  };
}

const TRACK = { straight: 36, radius: 34, photos: 24 };
const LAP = TRACK.straight * 2 + FULL_TURN * TRACK.radius;
function trackPoint(distance: number): { x: number; y: number; turn: number } {
  const { straight, radius } = TRACK;
  const bend = Math.PI * radius;
  const run = distance % LAP;
  if (run < straight) return { x: CENTRE - straight / 2 + run, y: 50 + radius, turn: 0 };
  if (run < straight + bend) {
    const angle = Math.PI / 2 - (run - straight) / radius;
    return { x: CENTRE + straight / 2 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius, turn: degrees(angle) - 90 };
  }
  if (run < straight * 2 + bend) return { x: CENTRE + straight / 2 - (run - straight - bend), y: 50 - radius, turn: -180 };
  const angle = -Math.PI / 2 - (run - straight * 2 - bend) / radius;
  return { x: CENTRE - straight / 2 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius, turn: degrees(angle) - 90 };
}

function track(index: number, seconds: number): Place {
  const home = TRACK.straight / 2 + (index / TRACK.photos) * LAP;
  const { x, y, turn } = trackPoint(home + LAP * easeInOut(seconds / 3.4));
  return { x, y, size: 11.6, turn: seconds < 3.4 ? turn : upright(turn), squash: 1 };
}

const SEAT_ROWS = [7, 8, 9] as const;
function hall(index: number, seconds: number): Place {
  const { row, place, count } = seat(index, SEAT_ROWS);
  const depth = 30 + row * 13;
  const angle = ((place - (count - 1) / 2) * 11.9) / (depth * 1.28);
  const wave = Math.max(0, Math.sin(seconds * 4.4 - place * 0.55 - row * 0.5)) * fading(seconds, 1.8) * 4;
  return {
    x: CENTRE + Math.sin(angle) * depth * 1.28,
    y: 20 + Math.cos(angle) * depth + row * 3 - wave,
    size: 11.2,
    turn: degrees(-angle) * 0.55,
    squash: 1,
  };
}

const FLAGS_EACH = 8;
export const SWAGS = [{ top: 13, sag: 13 }, { top: 41, sag: 14 }, { top: 69, sag: 13 }] as const;
function bunting(index: number, seconds: number): Place {
  const { top, sag } = SWAGS[Math.floor(index / FLAGS_EACH)] ?? SWAGS[0];
  const share = ((index % FLAGS_EACH) + 0.5) / FLAGS_EACH;
  const slope = degrees(Math.atan2(4 * sag * (1 - 2 * share), 100));
  const gust = Math.sin(seconds * 3.2 - share * 4) * fading(seconds, 2.2) * 12;
  return { x: 5 + share * 100, y: top + 4 * sag * share * (1 - share) + 6, size: 12.2, turn: slope + gust, squash: 1 };
}

export const FORMATIONS: Record<SampleKind, Formation> = {
  wedding: { count: 24, gap: 11, at: rings },
  birthday: { count: 24, gap: 22, at: cake },
  race: { count: TRACK.photos, gap: 0, at: track },
  conference: { count: 24, gap: 3, at: hall },
  trip: { count: ROUTE_PHOTOS, gap: ROUTE_PHOTOS - 1, at: route },
  work: { count: 33, gap: 16, at: mirrorBall },
  street: { count: SWAGS.length * FLAGS_EACH, gap: 12, at: bunting },
};

export function routeLine(): string {
  return ROUTE_POINTS.filter((_, step) => step % 10 === 0)
    .map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join("");
}

const CLOSE_UPS = 3;

// There are more places than photos, so a photo shown again is a different part of it.
export function photoFor(index: number, photoCount: number): { photo: number; closeUp: number } {
  return { photo: (index * 7) % photoCount, closeUp: Math.floor(index / photoCount) % CLOSE_UPS };
}
