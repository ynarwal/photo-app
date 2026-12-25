import { EVENT_LIFETIME_MS, PAID_EVENT_LIFETIME_MS, type Plan } from "../../core/event";
import type { GiftPurchase, PackPurchase, Payment } from "./stripe";
import { FREE_LIMIT, GUEST_LIMITS, NEAR_FREE_LIMIT, PAID_TIERS, paidTier, parsePlan, type PackCredit, type Tier, type UnusedGift } from "./tiers";

// A guest counts once, the first time they add a photo or a guestbook note. The host never counts.
export function countGuest(env: Env, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare("INSERT OR IGNORE INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, guestId, Date.now());
}

export type RankedGuest = { plan: Plan; ahead: number; isNew: boolean };

export async function countAndRankGuest(env: Env, eventId: number, guestId: string): Promise<RankedGuest | undefined> {
  const [counted, ranked] = await env.DB.batch([
    countGuest(env, eventId, guestId),
    env.DB.prepare(
      `SELECT plan, (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1
          AND rowid < (SELECT rowid FROM event_guests WHERE event_id = ?1 AND guest_id = ?2)) AS ahead
        FROM events WHERE id = ?1`,
    ).bind(eventId, guestId),
  ]);
  const row = ranked!.results[0] as { plan: Plan; ahead: number } | undefined;
  if (!row) return undefined;
  return { ...row, isNew: (counted?.meta.changes ?? 0) > 0 };
}

export type LimitEvent = { id: number; name: string };

// Claims the email in the same write that checks the count, so two guests arriving together can't both send it.
function claimLimitEmail(env: Env, eventId: number, column: "near_limit_emailed_at" | "past_limit_emailed_at", minGuests: number) {
  return env.DB.prepare(
    `UPDATE events SET ${column} = ?3 WHERE id = ?1 AND plan = 'free' AND ${column} IS NULL
      AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) >= ?2
      RETURNING id, name`,
  ).bind(eventId, minGuests, Date.now());
}

export type TierLimitEvent = LimitEvent & { guests: number; plan: Plan; site_id: number | null; site_origin: string | null; site_theme: string | null };

// Remembers which tier was emailed, so the host hears once per tier and again only after moving up and outgrowing that one.
function claimTierLimitEmail(env: Env, eventId: number) {
  return env.DB.prepare(
    `UPDATE events SET tier_limit_emailed_plan = plan WHERE id = ?1
      AND tier_limit_emailed_plan IS NOT plan
      AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1)
        > CASE plan WHEN 'guests_25' THEN ?2 WHEN 'guests_50' THEN ?3 WHEN 'guests_100' THEN ?4 WHEN 'guests_250' THEN ?5 WHEN 'guests_500' THEN ?6 END
      RETURNING id, name, plan, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, CASE WHEN plan = 'free' OR site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = events.site_id ORDER BY version DESC LIMIT 1) END AS site_theme,
        CASE plan WHEN 'guests_25' THEN ?2 WHEN 'guests_50' THEN ?3 WHEN 'guests_100' THEN ?4 WHEN 'guests_250' THEN ?5 WHEN 'guests_500' THEN ?6 END AS guests`,
  ).bind(eventId, GUEST_LIMITS.guests_25, GUEST_LIMITS.guests_50, GUEST_LIMITS.guests_100, GUEST_LIMITS.guests_250, GUEST_LIMITS.guests_500);
}

export async function claimLimitEmails(env: Env, eventId: number): Promise<{ near: LimitEvent[]; past: LimitEvent[]; pastTier: TierLimitEvent[] }> {
  // The free claims return only the LimitEvent columns; only the tier claim adds guests and plan.
  const [near, past, pastTier] = await env.DB.batch<TierLimitEvent>([
    claimLimitEmail(env, eventId, "near_limit_emailed_at", NEAR_FREE_LIMIT),
    claimLimitEmail(env, eventId, "past_limit_emailed_at", FREE_LIMIT + 1),
    claimTierLimitEmail(env, eventId),
  ]);
  return { near: near?.results ?? [], past: past?.results ?? [], pastTier: pastTier?.results ?? [] };
}

export type LimitEmailClaim =
  | { kind: "near"; eventId: number }
  | { kind: "past"; eventId: number }
  | { kind: "tier"; eventId: number; plan: Plan };

// Undoes a claim whose email failed to send, and marks the event so the five-minute job claims and tries it again
// even when no other guest arrives.
export async function releaseLimitEmail(env: Env, claim: LimitEmailClaim): Promise<void> {
  const now = Date.now();
  if (claim.kind === "tier") {
    await env.DB.prepare("UPDATE events SET tier_limit_emailed_plan = NULL, limit_email_failed_at = ?3 WHERE id = ?1 AND tier_limit_emailed_plan = ?2")
      .bind(claim.eventId, claim.plan, now)
      .run();
    return;
  }
  if (claim.kind === "near") {
    await env.DB.prepare("UPDATE events SET near_limit_emailed_at = NULL, limit_email_failed_at = ?2 WHERE id = ?1").bind(claim.eventId, now).run();
    return;
  }
  await env.DB.prepare("UPDATE events SET past_limit_emailed_at = NULL, limit_email_failed_at = ?2 WHERE id = ?1").bind(claim.eventId, now).run();
}

const RETRY_BATCH = 50;

// Takes the events whose limit email failed, clearing each mark only if no newer failure has replaced it since it was read.
export async function takeFailedLimitEmails(env: Env): Promise<number[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, limit_email_failed_at FROM events WHERE limit_email_failed_at IS NOT NULL ORDER BY limit_email_failed_at LIMIT ?1",
  )
    .bind(RETRY_BATCH)
    .all<{ id: number; limit_email_failed_at: number }>();
  if (results.length === 0) return [];
  const cleared = await env.DB.batch<{ id: number }>(
    results.map((row) =>
      env.DB.prepare("UPDATE events SET limit_email_failed_at = NULL WHERE id = ?1 AND limit_email_failed_at = ?2 RETURNING id").bind(row.id, row.limit_email_failed_at),
    ),
  );
  return cleared.flatMap((result) => result.results.map((row) => row.id));
}

// planBefore is the event's plan when Stripe first sent this payment, or null when the event was already gone.
// isNew is false when Stripe sent this session before. isApplied is null once the event and its payment row are deleted.
// isReturned is true once the money the payment was owed back has been refunded.
export type RecordedPayment = { planBefore: Plan | null; isNew: boolean; isApplied: boolean | null; isReturned: boolean };

function plansBelow(tier: Tier): string {
  const lower: Plan[] = ["free", ...PAID_TIERS.filter((other) => other.guests < tier.guests).map((other) => other.plan)];
  return JSON.stringify(lower);
}

// Moves the event up to the tier, keeps it a year from creation, and shows the held photos of guests who now fit inside it.
// Only ever moves up. The condition is SQL that must also hold, where ?1 is the event and ?2 the tier.
function upgradeStatements(env: Env, eventId: number, tier: Tier, condition = "TRUE"): D1PreparedStatement[] {
  return [
    env.DB.prepare(
      `UPDATE events SET plan = ?2,
        expires_at = MAX(COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}), created_at + ${PAID_EVENT_LIFETIME_MS}),
        warned_60_at = CASE WHEN plan = 'free' THEN NULL ELSE warned_60_at END,
        warned_80_at = CASE WHEN plan = 'free' THEN NULL ELSE warned_80_at END
        WHERE id = ?1 AND plan IN (SELECT value FROM json_each(?3)) AND ${condition}`,
    ).bind(eventId, tier.plan, plansBelow(tier)),
    env.DB.prepare(
      `WITH fitting AS (SELECT guest_id FROM event_guests AS counted WHERE event_id = ?1
          AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1 AND rowid < counted.rowid) < ?3)
        UPDATE photos SET held = 0, shared_at = unixepoch() * 1000 WHERE event_id = ?1 AND held = 1
          AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND plan = ?2)
          AND (guest_id IN (SELECT guest_id FROM fitting)
            OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id IN (SELECT guest_id FROM fitting)))`,
    ).bind(eventId, tier.plan, tier.guests),
  ];
}

// Records the payment and upgrades the event. A repeated or late webhook changes nothing but its own payment row.
export async function upgradeEvent(env: Env, { sessionId, paymentIntent, eventId, tier, amount, currency }: Payment): Promise<RecordedPayment> {
  const results = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("INSERT OR IGNORE INTO payment_refunds (stripe_session_id, payment_intent, plan_before) VALUES (?1, ?2, (SELECT plan FROM events WHERE id = ?3))").bind(sessionId, paymentIntent, eventId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at)
        SELECT ?1, id, ?2, ?3, ?7, plan IN (SELECT value FROM json_each(?4)), ?5 FROM events WHERE id = ?6`,
    ).bind(sessionId, tier.plan, amount, plansBelow(tier), Date.now(), eventId, currency),
    ...upgradeStatements(env, eventId, tier),
    env.DB.prepare(
      `SELECT plan_before, returned_at, (SELECT applied FROM payments WHERE payments.stripe_session_id = payment_refunds.stripe_session_id) AS applied
        FROM payment_refunds WHERE stripe_session_id = ?`,
    ).bind(sessionId),
  ]);
  const row = results.at(-1)?.results[0];
  return {
    planBefore: parsePlan(row?.plan_before),
    isNew: (results[1]?.meta.changes ?? 0) > 0,
    isApplied: typeof row?.applied === "number" ? row.applied === 1 : null,
    isReturned: typeof row?.returned_at === "number",
  };
}

export async function recordReturn(env: Env, sessionId: string, cents: number): Promise<void> {
  await env.DB.prepare("UPDATE payment_refunds SET returned_cents = ?2, returned_at = ?3 WHERE stripe_session_id = ?1 AND returned_at IS NULL").bind(sessionId, cents, Date.now()).run();
}

// plan-kept means the event has since moved off the plan this payment bought, so the owner decides what it keeps.
// nothing-to-undo means the refund was seen before, the payment never moved the plan, or the event is gone.
export type RefundedPayment = { sessionId: string; eventId: number | null } & (
  | { outcome: "moved-back"; from: Plan; to: Plan }
  | { outcome: "plan-kept"; bought: Plan; eventPlan: Plan }
  | { outcome: "nothing-to-undo" }
);

// Marks an event payment refunded in full and moves its event back to the plan it had before, once. Returns null when the payment wasn't for an event.
// Only the plan changes: the event keeps its expiry date, its settings and every photo, shown or held.
export async function refundEventPayment(env: Env, paymentIntent: string): Promise<RefundedPayment | null> {
  const [found, moved] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT payment_refunds.stripe_session_id, payment_refunds.plan_before, payment_refunds.refunded_at, payments.event_id, payments.plan, payments.applied, events.plan AS event_plan
        FROM payment_refunds LEFT JOIN payments USING (stripe_session_id) LEFT JOIN events ON events.id = payments.event_id
        WHERE payment_refunds.payment_intent = ?`,
    ).bind(paymentIntent),
    env.DB.prepare(
      `UPDATE events SET plan = (SELECT plan_before FROM payment_refunds WHERE payment_intent = ?1)
        WHERE id IN (SELECT payments.event_id FROM payments JOIN payment_refunds USING (stripe_session_id)
          WHERE payment_refunds.payment_intent = ?1 AND payment_refunds.refunded_at IS NULL AND payment_refunds.plan_before IS NOT NULL
            AND payments.applied = 1 AND payments.plan = events.plan)`,
    ).bind(paymentIntent),
    env.DB.prepare("UPDATE payment_refunds SET refunded_at = ?2 WHERE payment_intent = ?1 AND refunded_at IS NULL").bind(paymentIntent, Date.now()),
  ]);
  const row = found?.results[0];
  if (!row) return null;
  const payment = { sessionId: String(row.stripe_session_id), eventId: typeof row.event_id === "number" ? row.event_id : null };
  const bought = parsePlan(row.plan);
  const eventPlan = parsePlan(row.event_plan);
  const planBefore = parsePlan(row.plan_before);
  const isMoved = (moved?.meta.changes ?? 0) > 0;
  if (isMoved && bought && planBefore) return { ...payment, outcome: "moved-back", from: bought, to: planBefore };
  const isFirstRefundOfAppliedPayment = row.refunded_at === null && row.applied === 1 && row.plan_before !== null;
  if (isFirstRefundOfAppliedPayment && bought && eventPlan) return { ...payment, outcome: "plan-kept", bought, eventPlan };
  return { ...payment, outcome: "nothing-to-undo" };
}

// Credits are added only while no refund is recorded, so a late repeat of a refunded purchase adds nothing back.
function recordCreditPayment(env: Env, sessionId: string, paymentIntent: string | null): D1PreparedStatement {
  return env.DB.prepare("INSERT OR IGNORE INTO credit_payments (stripe_session_id, payment_intent) VALUES (?1, ?2)").bind(sessionId, paymentIntent);
}

// Adds a pack's credits to the host who paid. Stripe can send the same purchase twice, and the second adds nothing.
export async function addPackCredits(env: Env, { sessionId, paymentIntent, hostEmail, pack }: PackPurchase): Promise<void> {
  const numbers = Array.from({ length: pack.events }, (_, i) => i + 1);
  await env.DB.batch([
    recordCreditPayment(env, sessionId, paymentIntent),
    env.DB.prepare(
      `INSERT OR IGNORE INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at)
        SELECT ?1, value, ?2, ?3, ?4 FROM json_each(?5) WHERE NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`,
    ).bind(sessionId, hostEmail, pack.tier.plan, Date.now(), JSON.stringify(numbers)),
  ]);
}

export async function findCreditSession(env: Env, paymentIntent: string): Promise<string | null> {
  const sessionId: unknown = await env.DB.prepare("SELECT stripe_session_id FROM credit_payments WHERE payment_intent = ?").bind(paymentIntent).first("stripe_session_id");
  return typeof sessionId === "string" ? sessionId : null;
}

// Marks the payment refunded and removes its unused credits, returning how many. Spent credits and their events stay as they are.
export async function refundCredits(env: Env, sessionId: string, paymentIntent: string): Promise<number> {
  const [, removed] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO credit_payments (stripe_session_id, payment_intent, refunded_at) VALUES (?1, ?2, ?3)
        ON CONFLICT (stripe_session_id) DO UPDATE SET refunded_at = COALESCE(refunded_at, excluded.refunded_at), payment_intent = COALESCE(payment_intent, excluded.payment_intent)`,
    ).bind(sessionId, paymentIntent, Date.now()),
    env.DB.prepare("DELETE FROM pack_credits WHERE stripe_session_id = ? AND used_at IS NULL").bind(sessionId),
  ]);
  return removed?.meta.changes ?? 0;
}

export type GiftEmailClaim = { sessionId: string; claimedAt: number };

// Adds a gift's one credit for the recipient and the gift itself, once per Stripe session, and claims its email.
// Returns null when the email was sent before or another delivery is sending it.
export async function addGift(env: Env, { sessionId, paymentIntent, tier, recipientEmail, fromName, note }: GiftPurchase): Promise<GiftEmailClaim | null> {
  const now = Date.now();
  const [, , , claim] = await env.DB.batch([
    recordCreditPayment(env, sessionId, paymentIntent),
    env.DB.prepare(
      `INSERT OR IGNORE INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at)
        SELECT ?1, 1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`,
    ).bind(sessionId, recipientEmail, tier.plan, now),
    env.DB.prepare(
      "INSERT OR IGNORE INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at, emailed_at) VALUES (?1, ?2, ?3, ?4, ?5, NULL)",
    ).bind(sessionId, recipientEmail, fromName, note, now),
    env.DB.prepare(`UPDATE gifts SET emailed_at = ?2 WHERE stripe_session_id = ?1 AND emailed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`).bind(sessionId, now),
  ]);
  const isClaimed = (claim?.meta.changes ?? 0) > 0;
  return isClaimed ? { sessionId, claimedAt: now } : null;
}

// Undoes a claim whose email failed to send, so Stripe's next delivery of the webhook claims and tries it again.
export async function releaseGiftEmail(env: Env, { sessionId, claimedAt }: GiftEmailClaim): Promise<void> {
  await env.DB.prepare("UPDATE gifts SET emailed_at = NULL WHERE stripe_session_id = ?1 AND emailed_at = ?2").bind(sessionId, claimedAt).run();
}

export async function findUnusedGifts(env: Env, tokenHash: string): Promise<UnusedGift[]> {
  const { results } = await env.DB.prepare(
    `SELECT gifts.from_name, pack_credits.plan FROM pack_credits JOIN gifts ON gifts.stripe_session_id = pack_credits.stripe_session_id
      WHERE pack_credits.buyer_email = (SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?) AND pack_credits.used_at IS NULL ORDER BY pack_credits.id`,
  )
    .bind(tokenHash, Date.now())
    .all();
  return results.flatMap((row) => {
    const tier = paidTier(Object(row).plan);
    const fromName: unknown = Object(row).from_name;
    return tier && typeof fromName === "string" ? [{ fromName, tier }] : [];
  });
}

// arrived counts the events added by the purchase the host is coming back from, 0 until its webhook comes.
export type PackCredits = { sizes: PackCredit[]; arrived: number };

export function packCreditsStatement(env: Env, tokenHash: string, boughtSession: string | null = null): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT plan, COUNT(*) AS total, COUNT(*) - COUNT(used_at) AS unused, COUNT(CASE WHEN stripe_session_id = ?2 THEN 1 END) AS arrived
      FROM pack_credits WHERE buyer_email = (SELECT email FROM sessions WHERE token_hash = ?1 AND expires_at > ?3) AND NOT EXISTS (SELECT 1 FROM gifts WHERE gifts.stripe_session_id = pack_credits.stripe_session_id)
      GROUP BY plan`,
  ).bind(tokenHash, boughtSession, Date.now());
}

// Smallest tier first.
export function packCredits(result: D1Result): PackCredits {
  const rows: Record<string, unknown>[] = result.results.map(Object);
  const sizes = PAID_TIERS.flatMap((tier) => {
    const row = rows.find(({ plan }) => plan === tier.plan);
    return row ? [{ tier, total: Number(row.total), left: Number(row.unused) }] : [];
  });
  return { sizes, arrived: rows.reduce((sum, row) => sum + Number(row.arrived), 0) };
}

export async function findPackCredits(env: Env, tokenHash: string, boughtSession: string | null = null): Promise<PackCredits> {
  return packCredits(await packCreditsStatement(env, tokenHash, boughtSession).all());
}

const HAS_CREDIT = "EXISTS (SELECT 1 FROM pack_credits WHERE event_id = ?1 AND plan = ?2)";

// Claims the host's oldest credit at the tier, a gift before a pack's, and upgrades the event with it in one transaction, so a credit is never spent
// without an upgrade. Once the event is at the tier nothing is claimed, so a second tap can't spend another.
export async function spendPackCredit(env: Env, eventId: number, hostEmail: string, tier: Tier): Promise<"used-gift" | "used-pack" | "none-left"> {
  const results = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `UPDATE pack_credits SET event_id = ?1, used_at = ?2
        WHERE id = (SELECT id FROM pack_credits WHERE buyer_email = ?3 AND plan = ?4 AND used_at IS NULL ORDER BY EXISTS (SELECT 1 FROM gifts WHERE gifts.stripe_session_id = pack_credits.stripe_session_id) DESC, id LIMIT 1)
          AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND plan IN (SELECT value FROM json_each(?5)))`,
    ).bind(eventId, Date.now(), hostEmail, tier.plan, plansBelow(tier)),
    ...upgradeStatements(env, eventId, tier, HAS_CREDIT),
    env.DB.prepare(
      `SELECT plan, EXISTS (SELECT 1 FROM pack_credits JOIN gifts ON gifts.stripe_session_id = pack_credits.stripe_session_id
                             WHERE pack_credits.event_id = events.id AND pack_credits.plan = ?2) AS gifted
        FROM events WHERE id = ?1`,
    ).bind(eventId, tier.plan),
  ]);
  const row = results.at(-1)?.results[0];
  if (row?.plan !== tier.plan) return "none-left";
  return row.gifted ? "used-gift" : "used-pack";
}
