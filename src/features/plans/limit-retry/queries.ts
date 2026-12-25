import type { Plan } from "../../../core/event";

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

// Clears the mark on the events whose limit email failed, oldest first, and returns them. A send that fails again marks the event again.
export async function takeFailedLimitEmails(env: Env): Promise<number[]> {
  const { results } = await env.DB.prepare(
    `UPDATE events SET limit_email_failed_at = NULL WHERE id IN
      (SELECT id FROM events WHERE limit_email_failed_at IS NOT NULL ORDER BY limit_email_failed_at LIMIT ?1)
      RETURNING id`,
  )
    .bind(RETRY_BATCH)
    .all();
  return results.map((row) => {
    if (typeof row.id !== "number") throw new Error("An event with a failed limit email has an id of the wrong type");
    return row.id;
  });
}
