export type Place = { x: number; y: number };

// `gold`, `dark` and `lit` run from 0 to 1. Places are percentages of the sky, and one below 100 is hidden behind the hills.
export type Sky = { gold: number; dark: number; lit: number; sun: Place; moon: Place };

type Stops = [hour: number, amount: number][];

// Hours run past 24 into the next morning, like the clock.
const GOLD: Stops = [[15, 0], [16.5, 0.15], [18.5, 1], [20, 1], [28, 1], [30, 1], [32, 0]];
const DARK: Stops = [[19, 0], [21, 1], [28, 1], [30, 0.1], [31, 0]];
const LIT: Stops = [[18.5, 0], [19.5, 1], [28, 1], [29, 0]];
const SUNSET = 20;
const SUNRISE = 29;
const MOON_HOURS = { rise: 19.5, set: 29.5 };
const BELOW = 130;

function amountAt(hour: number, stops: Stops): number {
  const next = stops.findIndex(([at]) => hour <= at);
  const [after, before] = [stops[next], stops[next - 1]];
  if (!after) return stops[stops.length - 1]?.[1] ?? 0;
  if (!before) return after[1];
  return before[1] + ((after[1] - before[1]) * (hour - before[0])) / (after[0] - before[0]);
}

function arc(share: number, { left, width, base, height }: { left: number; width: number; base: number; height: number }): Place {
  const isUp = share >= 0 && share <= 1;
  return { x: left + share * width, y: isUp ? base - Math.sin(share * Math.PI) * height : BELOW };
}

export function skyAt(minutes: number): Sky {
  const hour = minutes / 60;
  const isNextMorning = hour > 27;
  const sun = isNextMorning ? arc((hour - SUNRISE) / 12, { left: 8, width: 60, base: 100, height: 82 }) : arc((hour - 9) / (SUNSET - 9), { left: 20, width: 72, base: 100, height: 82 });
  const moon = arc((hour - MOON_HOURS.rise) / (MOON_HOURS.set - MOON_HOURS.rise), { left: 64, width: 34, base: 86, height: 60 });
  return { gold: amountAt(hour, GOLD), dark: amountAt(hour, DARK), lit: amountAt(hour, LIT), sun, moon };
}
