import type { Plan } from "../../../core/event";
import { parsePlan } from "../tiers";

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

// Undoes the claim on the email about running out of room for photos, and marks the event for the five-minute job.
export async function releasePhotoLimitEmail(env: Env, eventId: number, plan: Plan): Promise<void> {
  await env.DB.prepare("UPDATE events SET photo_limit_emailed_plan = NULL, limit_email_failed_at = ?3 WHERE id = ?1 AND photo_limit_emailed_plan = ?2")
    .bind(eventId, plan, Date.now())
    .run();
}

// Clears the mark on the events whose limit email failed, oldest first, and returns them with their plan now.
// A send that fails again marks the event again.
export async function takeFailedLimitEmails(env: Env): Promise<{ eventId: number; plan: Plan }[]> {
  const { results } = await env.DB.prepare(
    `UPDATE events SET limit_email_failed_at = NULL WHERE id IN
      (SELECT id FROM events WHERE limit_email_failed_at IS NOT NULL ORDER BY limit_email_failed_at LIMIT ?1)
      RETURNING id, plan`,
  )
    .bind(RETRY_BATCH)
    .all();
  return results.map((row) => {
    const { id } = row;
    const plan = parsePlan(row.plan);
    const hasTypes = typeof id === "number" && plan !== null;
    if (!hasTypes) throw new Error("An event with a failed limit email has a column of the wrong type");
    return { eventId: id, plan };
  });
}
