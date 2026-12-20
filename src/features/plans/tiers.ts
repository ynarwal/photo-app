import { formatCount } from "../../core/html";
import type { Plan } from "../../core/event";

export const FREE_LIMIT = 10;
export const NEAR_FREE_LIMIT = 8;

export const GUEST_LIMITS: Record<Plan, number | null> = {
  before_pricing: null,
  free: FREE_LIMIT,
  guests_25: 25,
  guests_50: 50,
  guests_100: 100,
  guests_250: 250,
  guests_500: 500,
};

type PaidPlan = Exclude<Plan, "before_pricing" | "free">;
export type Tier = { plan: PaidPlan; guests: number; cents: number };

const PACK_TIER: Tier = { plan: "guests_250", guests: 250, cents: 4499 };

export const PAID_TIERS: Tier[] = [
  { plan: "guests_25", guests: 25, cents: 249 },
  { plan: "guests_50", guests: 50, cents: 749 },
  { plan: "guests_100", guests: 100, cents: 1749 },
  PACK_TIER,
  { plan: "guests_500", guests: 500, cents: 6999 },
];

// Events paid for in advance, each upgraded to the pack's tier when the host uses it.
const PACK_EVENTS = 5;
const PACK_CENTS = 17900;
export const PACK = { events: PACK_EVENTS, tier: PACK_TIER, cents: PACK_CENTS, savedCents: PACK_EVENTS * PACK_TIER.cents - PACK_CENTS };

// The pack in words, for the landing page, so it can't disagree with what Checkout charges.
export const PACK_OFFER = `${PACK.events} events for up to ${PACK.tier.guests} guests each cost $${PACK.cents / 100}, paid once. You save ${price(PACK.savedCents)}.`;

// Every tier from free up, with what it costs. The landing page lists these, so it can't disagree with the upgrade sheet.
export const PRICE_LIST: { guests: number; label: string }[] = [
  { guests: FREE_LIMIT, label: "Free" },
  ...PAID_TIERS.map((tier) => ({ guests: tier.guests, label: price(tier.cents) })),
];

export function price(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export type UnusedCredits = { tier: Tier; packs: number; gifts: number };
export type UnusedGift = { fromName: string; tier: Tier };

export function paidTier(plan: unknown): Tier | null {
  return PAID_TIERS.find((tier) => tier.plan === plan) ?? null;
}

type Offer = Tier & { due: number };

// The tiers above the event's plan, each priced at the difference from what the host already paid.
// Events made before pricing keep everything free, so they get no offers.
export function upgradeOffers(plan: Plan): Offer[] {
  if (plan === "before_pricing") return [];
  const current = PAID_TIERS.find((tier) => tier.plan === plan);
  const paidCents = current?.cents ?? 0;
  const currentGuests = current?.guests ?? 0;
  return PAID_TIERS.filter((tier) => tier.guests > currentGuests).map((tier) => ({ ...tier, due: tier.cents - paidCents }));
}

export type CheckoutReturn = { kind: "confirming" } | { kind: "upgraded" | "prepaid" | "gift"; guests: number };

// What to tell a host coming back from Checkout, whose link names the tier they bought. Stripe usually confirms before
// sending them back. A delayed payment, such as a bank debit, can take days.
export function checkoutReturn(plan: Plan, params: URLSearchParams): CheckoutReturn | null {
  const current = paidTier(plan);
  const returned = params.get("checkout");
  if (returned === "prepaid" && current) return { kind: "prepaid", guests: current.guests };
  if (returned === "gift" && current) return { kind: "gift", guests: current.guests };
  if (returned !== "done") return null;
  const bought = paidTier(params.get("tier"));
  const isUpgraded = bought !== null && current !== null && current.guests >= bought.guests;
  return isUpgraded ? { kind: "upgraded", guests: current.guests } : { kind: "confirming" };
}

// "Free · 3 of 10 guests". Events made before pricing have no limit, so they keep the plain count.
export function planLine(plan: Plan, counted: number, plainCount: string): string {
  const limit = GUEST_LIMITS[plan];
  if (limit === null) return `Made before pricing · ${plainCount}`;
  const label = plan === "free" ? "Free" : "Paid";
  return `${label} · ${formatCount(counted)} of ${formatCount(limit)} guests`;
}
