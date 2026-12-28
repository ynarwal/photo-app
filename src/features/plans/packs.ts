import { BIG_TIER, oldSizePrices, soldTier, type Currency, type Prices, type Tier } from "./tiers";

export const PACK_COUNTS = [3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50] as const;
export const PACK_DISCOUNTS = [
  { from: 3, percent: 30 },
  { from: 5, percent: 43 },
  { from: 10, percent: 45 },
  { from: 20, percent: 50 },
] as const;

export const PACK_RANGE = { fewest: PACK_COUNTS[0], most: PACK_COUNTS[11], leastOff: PACK_DISCOUNTS[0].percent, mostOff: PACK_DISCOUNTS[3].percent };

export type PackCount = (typeof PACK_COUNTS)[number];
// Events paid for in advance, each upgraded to the pack's tier when the host uses it.
export type Pack = { events: PackCount; tier: Tier };

// Reads the buyer's form and, after payment, the Checkout metadata the form produced.
export function parsePack(events: unknown, plan: unknown): Pack | null {
  const tier = soldTier(plan);
  const count = PACK_COUNTS.find((candidate) => String(candidate) === events);
  return count && tier ? { events: count, tier } : null;
}

export function percentOff(events: PackCount): number {
  return Math.max(...PACK_DISCOUNTS.filter(({ from }) => events >= from).map(({ percent }) => percent));
}

export const START_PACK: Pack = { events: 5, tier: BIG_TIER };

export type PackCost = { each: number; total: number; saved: number };

export function packCost({ events, tier }: Pack, currency: Currency): PackCost {
  const single = tier.prices[currency];
  const each = Math.floor((single * (100 - percentOff(events))) / 100);
  return { each, total: each * events, saved: (single - each) * events };
}

// The only pack sold until December 2026. Its Checkout metadata names no size or count.
const OLD_PACK: Pack = { events: 5, tier: { ...BIG_TIER, plan: "guests_250" } };
const OLD_PACK_PRICES: Prices = { usd: 17900, gbp: 13900, eur: 15500, aud: 27500 };

export type PackDue = { pack: Pack; due: number };

export function oldPackDue(currency: Currency): PackDue {
  return { pack: OLD_PACK, due: OLD_PACK_PRICES[currency] };
}

const OLD_SIZE_DISCOUNTS = [
  { from: 3, percent: 10 },
  { from: 5, percent: 20 },
  { from: 10, percent: 25 },
  { from: 20, percent: 30 },
];

// A pack of an old 100 or 250 guest size, started before December 2026 at that time's prices and discounts. Its events count as the biggest size.
export function oldSizePackDue(events: unknown, plan: unknown, currency: Currency): PackDue | null {
  const prices = oldSizePrices(plan);
  const count = PACK_COUNTS.find((candidate) => String(candidate) === events);
  if (!prices || !count) return null;
  const percent = Math.max(...OLD_SIZE_DISCOUNTS.filter(({ from }) => count >= from).map(({ percent }) => percent));
  const each = Math.floor((prices[currency] * (100 - percent)) / 100);
  return { pack: { events: count, tier: BIG_TIER }, due: each * count };
}
