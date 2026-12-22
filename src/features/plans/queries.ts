import { EVENT_LIFETIME_MS, EVENT_WRAPPER, newShareToken, PAID_EVENT_LIFETIME_MS, type Plan } from "../../core/event";
import { isWrapper, type Wrapper } from "../../core/layout";
import { addLogoIfNone } from "../logo";
import type { GiftPurchase, PackPurchase, Payment } from "./stripe";
import { FREE_LIMIT, GUEST_LIMITS, NEAR_FREE_LIMIT, PACK, PAID_TIERS, paidTier, upgradeOffers, type Tier, type UnusedCredits, type UnusedGift } from "./tiers";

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

export type LimitEvent = { id: number; name: string; wrapper: string; host_email: string };

// Claims the email in the same write that checks the count, so two guests arriving together can't both send it.
function claimLimitEmail(env: Env, eventId: number, column: "near_limit_emailed_at" | "past_limit_emailed_at", minGuests: number) {
  return env.DB.prepare(
    `UPDATE events SET ${column} = ?3 WHERE id = ?1 AND plan = 'free' AND ${column} IS NULL
      AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) >= ?2
      RETURNING id, name, ${EVENT_WRAPPER}, host_email`,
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
      RETURNING id, name, wrapper, host_email, plan, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin, CASE WHEN plan = 'free' OR site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = events.site_id ORDER BY version DESC LIMIT 1) END AS site_theme,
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

// Undoes a claim whose email failed to send, so the next guest's contribution claims and tries it again.
export async function releaseLimitEmail(env: Env, claim: LimitEmailClaim): Promise<void> {
  if (claim.kind === "tier") {
    await env.DB.prepare("UPDATE events SET tier_limit_emailed_plan = NULL WHERE id = ?1 AND tier_limit_emailed_plan = ?2")
      .bind(claim.eventId, claim.plan)
      .run();
    return;
  }
  if (claim.kind === "near") {
    await env.DB.prepare("UPDATE events SET near_limit_emailed_at = NULL WHERE id = ?1").bind(claim.eventId).run();
    return;
  }
  await env.DB.prepare("UPDATE events SET past_limit_emailed_at = NULL WHERE id = ?1").bind(claim.eventId).run();
}

// planBefore is null when the event no longer exists. isNew is false when Stripe sent this session before.
export type RecordedPayment = { planBefore: Plan | null; isNew: boolean };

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
export async function upgradeEvent(env: Env, { sessionId, eventId, tier, amount, currency }: Payment): Promise<RecordedPayment> {
  const [before, recorded] = await env.DB.batch<{ plan: Plan }>([
    env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(eventId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at)
        SELECT ?1, id, ?2, ?3, ?7, plan IN (SELECT value FROM json_each(?4)), ?5 FROM events WHERE id = ?6`,
    ).bind(sessionId, tier.plan, amount, plansBelow(tier), Date.now(), eventId, currency),
    ...upgradeStatements(env, eventId, tier),
  ]);
  return { planBefore: before?.results[0]?.plan ?? null, isNew: (recorded?.meta.changes ?? 0) > 0 };
}

// Credits are added only while no refund is recorded, so a late repeat of a refunded purchase adds nothing back.
function recordCreditPayment(env: Env, sessionId: string, paymentIntent: string | null): D1PreparedStatement {
  return env.DB.prepare("INSERT OR IGNORE INTO credit_payments (stripe_session_id, payment_intent) VALUES (?1, ?2)").bind(sessionId, paymentIntent);
}

// Adds a pack's credits to the host who paid. Stripe can send the same purchase twice, and the second adds nothing.
export async function addPackCredits(env: Env, { sessionId, paymentIntent, hostEmail }: PackPurchase): Promise<void> {
  const numbers = Array.from({ length: PACK.events }, (_, i) => i + 1);
  await env.DB.batch([
    recordCreditPayment(env, sessionId, paymentIntent),
    env.DB.prepare(
      `INSERT OR IGNORE INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at)
        SELECT ?1, value, ?2, ?3, ?4 FROM json_each(?5) WHERE NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`,
    ).bind(sessionId, hostEmail, PACK.tier.plan, Date.now(), JSON.stringify(numbers)),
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

export async function findUnusedGifts(env: Env, email: string): Promise<UnusedGift[]> {
  const { results } = await env.DB.prepare(
    `SELECT gifts.from_name, pack_credits.plan FROM pack_credits JOIN gifts ON gifts.stripe_session_id = pack_credits.stripe_session_id
      WHERE pack_credits.buyer_email = ? AND pack_credits.used_at IS NULL ORDER BY pack_credits.id`,
  )
    .bind(email)
    .all();
  return results.flatMap((row) => {
    const tier = paidTier(Object(row).plan);
    const fromName: unknown = Object(row).from_name;
    return tier && typeof fromName === "string" ? [{ fromName, tier }] : [];
  });
}

// hasArrived says whether the purchase the host is coming back from has been added yet.
export type PackCredits = { total: number; left: number; hasArrived: boolean };

export function packCreditsStatement(env: Env, hostEmail: string, boughtSession: string | null = null): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT COUNT(*) AS total, COUNT(*) - COUNT(used_at) AS unused, COUNT(CASE WHEN stripe_session_id = ?2 THEN 1 END) AS arrived
      FROM pack_credits WHERE buyer_email = ?1 AND NOT EXISTS (SELECT 1 FROM gifts WHERE gifts.stripe_session_id = pack_credits.stripe_session_id)`,
  ).bind(hostEmail, boughtSession);
}

export function packCredits(result: D1Result): PackCredits {
  const row: Record<string, unknown> = Object(result.results[0]);
  return { total: Number(row.total), left: Number(row.unused), hasArrived: Number(row.arrived) > 0 };
}

export async function findPackCredits(env: Env, hostEmail: string, boughtSession: string | null = null): Promise<PackCredits> {
  return packCredits(await packCreditsStatement(env, hostEmail, boughtSession).all());
}

// Unused credits at the tiers above the event's plan, smallest tier first, with packs and gifts counted apart.
export function unusedCreditsStatement(env: Env, hostEmail: string, plan: Plan): D1PreparedStatement {
  const above = JSON.stringify(upgradeOffers(plan).map((offer) => offer.plan));
  return env.DB.prepare(
    `SELECT plan, COUNT(*) - COUNT(gifts.id) AS packs, COUNT(gifts.id) AS gifts
      FROM pack_credits LEFT JOIN gifts ON gifts.stripe_session_id = pack_credits.stripe_session_id
      WHERE buyer_email = ?1 AND used_at IS NULL AND plan IN (SELECT value FROM json_each(?2)) GROUP BY plan`,
  ).bind(hostEmail, above);
}

export function unusedCredits(result: D1Result): UnusedCredits[] {
  return PAID_TIERS.flatMap((tier) => {
    const row = result.results.find((candidate) => Object(candidate).plan === tier.plan);
    return row ? [{ tier, packs: Number(Object(row).packs), gifts: Number(Object(row).gifts) }] : [];
  });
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

export type Brand = { logo: string | null; wrapper: Wrapper | null };

export async function findBrand(env: Env, email: string): Promise<Brand> {
  const row = await env.DB.prepare("SELECT logo, wrapper FROM host_brands WHERE email = ?").bind(email).first();
  return { logo: typeof row?.logo === "string" ? row.logo : null, wrapper: isWrapper(row?.wrapper) ? row.wrapper : null };
}

function brandLogoKey(logo: string): string {
  return `brands/${logo}`;
}

export function readBrandLogo(env: Env, logo: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(brandLogoKey(logo));
}

// Stores the new logo before pointing the host at it, then drops the old file. Events keep their own copies.
export async function saveBrandLogo(env: Env, email: string, previous: string | null, file: File): Promise<void> {
  const logo = newShareToken();
  await env.PHOTOS.put(brandLogoKey(logo), file.stream(), { httpMetadata: { contentType: file.type } });
  await env.DB.prepare("INSERT INTO host_brands (email, logo) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET logo = excluded.logo").bind(email, logo).run();
  if (previous) await env.PHOTOS.delete(brandLogoKey(previous));
}

export async function removeBrandLogo(env: Env, email: string, previous: string | null): Promise<void> {
  await env.DB.prepare("UPDATE host_brands SET logo = NULL WHERE email = ?").bind(email).run();
  if (previous) await env.PHOTOS.delete(brandLogoKey(previous));
}

export async function saveBrandColour(env: Env, email: string, wrapper: Wrapper): Promise<void> {
  await env.DB.prepare("INSERT INTO host_brands (email, wrapper) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET wrapper = excluded.wrapper").bind(email, wrapper).run();
}

// Puts the host's saved logo and colour on an event. Whatever the host already chose for that event stays.
export async function brandEvent(env: Env, eventId: number, email: string): Promise<void> {
  const brand = await findBrand(env, email);
  if (brand.wrapper) {
    await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ? AND wrapper = 'cobalt'").bind(brand.wrapper, eventId).run();
  }
  const saved = brand.logo ? await readBrandLogo(env, brand.logo) : null;
  if (saved) await addLogoIfNone(env, eventId, newShareToken(), saved);
}
