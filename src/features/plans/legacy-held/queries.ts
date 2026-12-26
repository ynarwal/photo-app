import { showFittingPhotos } from "../queries";
import { BIG_TIER, LEGACY_TIERS, parsePlan } from "../tiers";

const LEGACY_PLANS = JSON.stringify(LEGACY_TIERS.map((tier) => tier.plan));
const EVENTS_BATCH = 50;

// Events on a plan no longer sold held photos past its old limit. They count as the biggest size now, so no upgrade is left to show those photos.
export async function showLegacyHeldPhotos(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT events.id, events.plan FROM photos CROSS JOIN events ON events.id = photos.event_id
      WHERE photos.held = 1 AND events.plan IN (SELECT value FROM json_each(?1)) LIMIT ?2`,
  )
    .bind(LEGACY_PLANS, EVENTS_BATCH)
    .all();
  const updates = results.flatMap(({ id, plan }) => {
    const heldPlan = parsePlan(plan);
    return typeof id === "number" && heldPlan ? [showFittingPhotos(env, id, heldPlan, BIG_TIER.guests)] : [];
  });
  if (updates.length) await env.DB.batch(updates);
}
