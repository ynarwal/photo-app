import { currentTier, PACK_REFUND_DAYS, type RefundablePack } from "../tiers";

const DAY_MS = 24 * 60 * 60 * 1000;

function refundCutoff(now: number): number {
  return now - PACK_REFUND_DAYS * DAY_MS;
}

// A pack is refundable while none of its credits are used, it was bought less than 14 days ago, and it isn't a gift.
export async function findRefundablePacks(env: Env, tokenHash: string, now: number): Promise<RefundablePack[]> {
  const cutoff = refundCutoff(now);
  const { results } = await env.DB.prepare(
    `SELECT stripe_session_id, plan, COUNT(*) AS events, MIN(created_at) AS bought FROM pack_credits
      WHERE buyer_email = (SELECT email FROM sessions WHERE token_hash = ?1 AND expires_at > ?3) AND NOT EXISTS (SELECT 1 FROM gifts WHERE gifts.stripe_session_id = pack_credits.stripe_session_id)
      GROUP BY stripe_session_id HAVING COUNT(used_at) = 0 AND MIN(created_at) > ?2 ORDER BY bought`,
  )
    .bind(tokenHash, cutoff, now)
    .all();
  return results.flatMap((row) => {
    const sessionId: unknown = Object(row).stripe_session_id;
    const bought = Number(Object(row).bought);
    const tier = currentTier(Object(row).plan);
    const events = Number(Object(row).events);
    const daysLeft = Math.max(1, Math.ceil((bought - cutoff) / DAY_MS));
    return typeof sessionId === "string" && tier ? [{ sessionId, tier, events, daysLeft }] : [];
  });
}

type ClaimedCredit = { number: number; plan: string; createdAt: number };
export type PackRefundClaim = { sessionId: string; email: string; credits: ClaimedCredit[]; paymentIntent: string | null };

function claimedCredit(row: unknown): ClaimedCredit[] {
  const { number, plan, created_at: createdAt } = Object(row);
  return typeof plan === "string" ? [{ number: Number(number), plan, createdAt: Number(createdAt) }] : [];
}

// Takes a refundable pack's credits out in one write, so none can be spent while Stripe refunds it.
// Returns null when the pack isn't the host's or can no longer be refunded.
export async function claimPackRefund(env: Env, email: string, sessionId: string, now: number): Promise<PackRefundClaim | null> {
  const [removed, payment] = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM pack_credits WHERE stripe_session_id = ?3 AND stripe_session_id IN (
        SELECT stripe_session_id FROM pack_credits
          WHERE buyer_email = ?1 AND stripe_session_id = ?3 AND NOT EXISTS (SELECT 1 FROM gifts WHERE gifts.stripe_session_id = ?3)
          GROUP BY stripe_session_id HAVING COUNT(used_at) = 0 AND MIN(created_at) > ?2)
        RETURNING number, plan, created_at`,
    ).bind(email, refundCutoff(now), sessionId),
    env.DB.prepare("SELECT payment_intent FROM credit_payments WHERE stripe_session_id = ?").bind(sessionId),
  ]);
  const credits = (removed?.results ?? []).flatMap(claimedCredit);
  if (!credits.length) return null;
  const paymentIntent: unknown = Object(payment?.results[0]).payment_intent;
  return { sessionId, email, credits, paymentIntent: typeof paymentIntent === "string" ? paymentIntent : null };
}

// Puts back the credits of a claim whose refund Stripe didn't make. When only Stripe's answer was lost, its webhook may have
// marked the payment refunded already, and then the credits stay out.
export async function releasePackRefund(env: Env, { sessionId, email, credits }: PackRefundClaim): Promise<void> {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at)
      SELECT ?1, json_extract(value, '$.number'), ?2, json_extract(value, '$.plan'), json_extract(value, '$.createdAt') FROM json_each(?3) WHERE NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`,
  )
    .bind(sessionId, email, JSON.stringify(credits))
    .run();
}
