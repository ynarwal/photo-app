import type { Plan } from "../../../core/event";
import type { PrepaidEvents } from "../../../core/feature";
import { IS_PHOTO_SQL } from "../../../core/photos";
import { sumOf } from "../queries";
import { currentTier, PAID_TIERS, plansSoldAs, upgradeOffers } from "../tiers";

// The event's photo count, and the host's unused credits at the tiers above the event's plan, with packs and gifts counted apart.
// One row per plan with credits, or a single row with no plan when there are none. Every row carries the photo count.
export function planPageStatement(env: Env, eventId: number, hostEmail: string, plan: Plan): D1PreparedStatement {
  const above = JSON.stringify(upgradeOffers(plan).flatMap(plansSoldAs));
  return env.DB.prepare(
    `SELECT stored.photos, credits.plan, credits.packs, credits.gifts
      FROM (SELECT COUNT(*) AS photos FROM photos WHERE event_id = ?3 AND ${IS_PHOTO_SQL}) AS stored
      LEFT JOIN (SELECT plan, COUNT(*) - COUNT(gifts.id) AS packs, COUNT(gifts.id) AS gifts
        FROM pack_credits LEFT JOIN gifts ON gifts.stripe_session_id = pack_credits.stripe_session_id
        WHERE buyer_email = ?1 AND used_at IS NULL AND plan IN (SELECT value FROM json_each(?2)) GROUP BY plan) AS credits ON 1`,
  ).bind(hostEmail, above, eventId);
}

export function storedPhotos(result: D1Result): number {
  return Number(Object(result.results[0]).photos ?? 0);
}

// Smallest tier first.
export function unusedCredits(result: D1Result): PrepaidEvents[] {
  const rows: Record<string, unknown>[] = result.results.map(Object);
  return PAID_TIERS.flatMap((tier) => {
    const held = rows.filter(({ plan }) => currentTier(plan) === tier);
    return held.length ? [{ plan: tier.plan, guests: tier.guests, packs: sumOf(held, "packs"), gifts: sumOf(held, "gifts") }] : [];
  });
}
