export type Tier = { guests: number; price: string; terms: string };
export type Tiers = [free: Tier, ...paid: Tier[]];

export type PriceView = {
  tier: Tier;
  isPastFree: boolean;
  heldGuests: number;
  door: string;
  spoken: string;
};

export function parseTiers(tiers: Tier[]): Tiers {
  const [free, ...paid] = tiers;
  if (!free) throw new Error("The price list has no tiers");
  return [free, ...paid];
}

function doorText(guests: number, freeLimit: number, price: string): string {
  const room = freeLimit - guests;
  if (room > 0) return `Everyone sees every photo. Room for ${room} more ${room === 1 ? "guest" : "guests"} for free.`;
  if (room === 0) return `That’s all ${freeLimit} free guests, and one more is at the door.`;
  const firstHeld = freeLimit + 1;
  const newcomers = guests === firstHeld ? `guest ${firstHeld} still gets in` : `guests ${firstHeld} to ${guests} still get in`;
  return `Stay on free, and ${newcomers}. Their photos wait for you. Pay ${price} once and everyone sees them.`;
}

export function priceView(guests: number, tiers: Tiers): PriceView {
  const [free] = tiers;
  const tier = tiers.find((candidate) => guests <= candidate.guests) ?? tiers[tiers.length - 1] ?? free;
  const isFree = tier === free;
  return {
    tier,
    isPastFree: !isFree,
    heldGuests: Math.max(0, guests - free.guests),
    door: doorText(guests, free.guests, tier.price),
    spoken: `${guests} ${guests === 1 ? "guest" : "guests"}, ${isFree ? "free" : `${tier.price} once`}`,
  };
}
