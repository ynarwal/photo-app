import { formatCount, photoCount } from "../../core/html";
import type { Plan } from "../../core/event";

export const FREE_LIMIT = 10;
export const NEAR_FREE_LIMIT = 8;

export const GUEST_LIMITS: Record<Plan, number | null> = {
  before_pricing: null,
  free: FREE_LIMIT,
  guests_25: 25,
  guests_50: 50,
  guests_100: 500,
  guests_250: 500,
  guests_500: 500,
};

// The biggest size is sold as over this many guests. Its own limit is on no price list.
const BIG_STARTS_OVER = 50;

// "25", or "Over 50" for the biggest size.
export function guestCount(guests: number): string {
  return guests > BIG_STARTS_OVER ? `Over ${BIG_STARTS_OVER}` : String(guests);
}

// "25 guests", or "over 50 guests" for the biggest size.
export function guestRoom(guests: number): string {
  return `${guestCount(guests).toLowerCase()} guests`;
}

// "up to 25 guests", or "over 50 guests" for the biggest size.
export function guestRange(guests: number): string {
  return guests > BIG_STARTS_OVER ? guestRoom(guests) : `up to ${guestRoom(guests)}`;
}

// Null for events made before pricing, which have no plan.
export function planName(plan: Plan): string | null {
  const limit = GUEST_LIMITS[plan];
  if (limit === null) return null;
  if (plan === "free") return "Free";
  return limit > BIG_STARTS_OVER ? `${guestCount(limit)} guests` : `${limit}-guest plan`;
}

// Photos an event can hold. Null means no limit.
export const PHOTO_LIMITS: Record<Exclude<Plan, "before_pricing">, number> & { before_pricing: null } = {
  before_pricing: null,
  free: 2_000,
  guests_25: 2_500,
  guests_50: 5_000,
  guests_100: 50_000,
  guests_250: 50_000,
  guests_500: 50_000,
};
const NEAR_LIMIT_SHARE = 0.8;

export function nearPhotoLimit(limit: number): number {
  return limit * NEAR_LIMIT_SHARE;
}

// The fewest and most photos a paid event can hold, by tier.
export function paidPhotoLimits(): { fewest: number; most: number } {
  const limits = PAID_TIERS.map((tier) => PHOTO_LIMITS[tier.plan]);
  return { fewest: Math.min(...limits), most: Math.max(...limits) };
}

type PaidPlan = Exclude<Plan, "before_pricing" | "free">;
export type Currency = "usd" | "gbp" | "eur" | "aud";
// Amounts in each currency's smallest unit, such as cents or pence, as Stripe takes them.
export type Prices = Record<Currency, number>;
export type Tier = { plan: PaidPlan; guests: number; prices: Prices };

export const BIG_TIER: Tier = { plan: "guests_500", guests: 500, prices: { usd: 2299, gbp: 1799, eur: 1999, aud: 3499 } };

export const PAID_TIERS: Tier[] = [
  { plan: "guests_25", guests: 25, prices: { usd: 249, gbp: 199, eur: 229, aud: 399 } },
  { plan: "guests_50", guests: 50, prices: { usd: 749, gbp: 599, eur: 649, aud: 1149 } },
  BIG_TIER,
];

// Sold until December 2026. Whatever was bought on them counts as the biggest size, and the prices are for payments still on their way.
export const LEGACY_250: Tier = { plan: "guests_250", guests: BIG_TIER.guests, prices: { usd: 4499, gbp: 3499, eur: 3899, aud: 6999 } };
export const LEGACY_TIERS: Tier[] = [{ plan: "guests_100", guests: BIG_TIER.guests, prices: { usd: 1749, gbp: 1399, eur: 1499, aud: 2699 } }, LEGACY_250];
const OLD_BIG_TIER: Tier = { ...BIG_TIER, prices: { usd: 6999, gbp: 5499, eur: 5999, aud: 10799 } };

export const CURRENCIES: Currency[] = ["usd", "gbp", "eur", "aud"];

export function parseCurrency(value: unknown): Currency | null {
  return CURRENCIES.find((currency) => currency === value) ?? null;
}

const SYMBOLS: Record<Currency, string> = { usd: "$", gbp: "£", eur: "€", aud: "A$" };

// Eurozone members, then the places that use the euro without being members.
const EURO_COUNTRIES = [
  "AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK",
  "AD", "MC", "SM", "VA", "ME", "XK",
];

export function currencyFor(country: string | undefined): Currency {
  if (country === "GB") return "gbp";
  if (country === "AU") return "aud";
  if (country && EURO_COUNTRIES.includes(country)) return "eur";
  return "usd";
}

export function price(amount: number, currency: Currency): string {
  return `${SYMBOLS[currency]}${(amount / 100).toFixed(2)}`;
}

function eachCurrency(amount: (currency: Currency) => number): Prices {
  return { usd: amount("usd"), gbp: amount("gbp"), eur: amount("eur"), aud: amount("aud") };
}

// Every tier from free up, with what it costs. The landing page lists these, so it can't disagree with the upgrade sheet.
export function priceList(currency: Currency): { guests: number; label: string; photos: number }[] {
  const free = { guests: FREE_LIMIT, label: "Free", photos: PHOTO_LIMITS.free };
  return [free, ...PAID_TIERS.map((tier) => ({ guests: tier.guests, label: price(tier.prices[currency], currency), photos: PHOTO_LIMITS[tier.plan] }))];
}

export const MOST_PHOTOS = "The most room for photos";

// How many photos a size on sale holds. The biggest names no number, like its guests.
export function namedPhotos(photos: number): string | null {
  return photos === PHOTO_LIMITS[BIG_TIER.plan] ? null : photoCount(photos);
}

// "5 prepaid events left, for up to 50 guests", or how many of each size when there are several.
export function prepaidLine(sizes: { guests: number; left: number }[]): string | null {
  const held = sizes.filter(({ left }) => left > 0);
  const [first] = held;
  if (!first) return null;
  const total = held.reduce((sum, { left }) => sum + left, 0);
  const events = `${total} prepaid ${total === 1 ? "event" : "events"} left`;
  if (held.length === 1) return `${events}, for ${guestRange(first.guests)}`;
  return `${events}: ${held.map(({ guests, left }) => `${left} for ${guestRange(guests)}`).join(", ")}`;
}

export type UnusedGift = { fromName: string; tier: Tier };

// A pack is refunded in full within this many days if none of its events were used.
export const PACK_REFUND_DAYS = 14;
// A pack the host can still refund, and how many days are left to do it.
export type RefundablePack = { sessionId: string; tier: Tier; events: number; daysLeft: number };
// A host's pack events of one size, bought and still unused.
export type PackCredit = { tier: Tier; total: number; left: number };

// A size a host can buy today. For forms.
export function soldTier(plan: unknown): Tier | null {
  return PAID_TIERS.find((tier) => tier.plan === plan) ?? null;
}

// A size as it was bought, at the price it had. For Checkout's metadata, which can name a size no longer sold.
export function boughtTier(plan: unknown): Tier | null {
  return [...PAID_TIERS, ...LEGACY_TIERS].find((tier) => tier.plan === plan) ?? null;
}

// The size on sale that a stored plan counts as.
export function currentTier(plan: unknown): Tier | null {
  const isLegacy = LEGACY_TIERS.some((tier) => tier.plan === plan);
  return isLegacy ? BIG_TIER : soldTier(plan);
}

// Every stored plan that counts as this size.
export function plansSoldAs(tier: Tier): Plan[] {
  return tier.plan === BIG_TIER.plan ? [tier.plan, ...LEGACY_TIERS.map(({ plan }) => plan)] : [tier.plan];
}

type Offer = Tier & { due: Prices };

// What moving an event from its plan up to a tier costs, or null when the tier has no more room.
// Events made before pricing keep everything free, so there is nothing to move them to.
function dueFrom(plan: Plan, tier: Tier): Prices | null {
  if (plan === "before_pricing") return null;
  const current = currentTier(plan);
  if (current === null) return tier.prices;
  if (tier.guests <= current.guests) return null;
  return eachCurrency((currency) => tier.prices[currency] - current.prices[currency]);
}

// The tiers above the event's plan, each priced at the difference from what the event's tier costs.
export function upgradeOffers(plan: Plan): Offer[] {
  return PAID_TIERS.flatMap((tier) => {
    const due = dueFrom(plan, tier);
    return due ? [{ ...tier, due }] : [];
  });
}

// What a payment that arrived should have been, or null when it bought no more room. A Checkout page opened before
// the biggest size got cheaper charged its old price, so exactly that amount counts as right.
export function paymentDue(plan: Plan, { tier, amount, currency }: { tier: Tier; amount: number; currency: Currency }): number | null {
  const due = dueFrom(plan, tier)?.[currency] ?? null;
  const oldDue = tier.plan === BIG_TIER.plan ? dueFrom(plan, OLD_BIG_TIER)?.[currency] : undefined;
  return amount === oldDue ? amount : due;
}

export type CheckoutReturn = { kind: "confirming" } | { kind: "upgraded" | "prepaid" | "gift"; guests: number };

// What to tell a host coming back from Checkout, whose link names the tier they bought. Stripe usually confirms before
// sending them back. A delayed payment, such as a bank debit, can take days.
export function checkoutReturn(plan: Plan, params: URLSearchParams): CheckoutReturn | null {
  const current = currentTier(plan);
  const returned = params.get("checkout");
  if (returned === "prepaid" && current) return { kind: "prepaid", guests: current.guests };
  if (returned === "gift" && current) return { kind: "gift", guests: current.guests };
  if (returned !== "done") return null;
  const bought = currentTier(params.get("tier"));
  const isUpgraded = bought !== null && current !== null && current.guests >= bought.guests;
  return isUpgraded ? { kind: "upgraded", guests: current.guests } : { kind: "confirming" };
}

// The limit to show beside the guest count. The biggest size has none to show until an event gets close to it.
export function shownGuestLimit(plan: Plan, counted: number): number | null {
  const limit = GUEST_LIMITS[plan];
  const isFarFromBigLimit = limit !== null && limit > BIG_STARTS_OVER && counted < limit * NEAR_LIMIT_SHARE;
  return isFarFromBigLimit ? null : limit;
}

// "Free · 3 of 10 guests", or "Paid · 120 guests" with no limit to show.
export function planLine(plan: Plan, counted: number, plainCount: string): string {
  if (plan === "before_pricing") return `Made before pricing · ${plainCount}`;
  const label = plan === "free" ? "Free" : "Paid";
  const limit = shownGuestLimit(plan, counted);
  if (limit !== null) return `${label} · ${formatCount(counted)} of ${formatCount(limit)} guests`;
  return `${label} · ${formatCount(counted)} ${counted === 1 ? "guest" : "guests"}`;
}

const MOST_TICKS = 50;

// The plan card's row of marks, true for a filled one. Bigger plans share 50 marks, so the row fits a phone.
// One guest always fills a mark, and the last mark fills only with the last guest.
export function guestTicks(counted: number, limit: number): boolean[] {
  const total = Math.min(limit, MOST_TICKS);
  const share = Math.floor((counted * total) / limit);
  const filled = counted > 0 ? Math.max(1, share) : 0;
  return Array.from({ length: total }, (_, index) => index < filled);
}

// A full event's next guests wait for an upgrade, and a host back from Checkout looks for their payment.
export function planComesFirst(plan: Plan, counted: number, checkout: CheckoutReturn | null): boolean {
  const limit = GUEST_LIMITS[plan];
  const isFull = limit !== null && counted >= limit;
  return isFull || checkout !== null;
}

export function parsePlan(value: unknown): Plan | null {
  const names: Plan[] = ["before_pricing", "free", ...PAID_TIERS.map((tier) => tier.plan), ...LEGACY_TIERS.map((tier) => tier.plan)];
  return names.find((plan) => plan === value) ?? null;
}
