const EMAIL_INTERVAL_MS = 60 * 60 * 1000;

export type FlaggedEvent = { name: string; wrapper: string; hostEmail: string };

function parseFlaggedEvent(row: Record<string, unknown>): FlaggedEvent {
  const { name, wrapper, host_email: hostEmail } = row;
  const hasTypes = typeof name === "string" && typeof wrapper === "string" && typeof hostEmail === "string";
  if (!hasTypes) throw new Error("A flagged photo's event has a column of the wrong type");
  return { name, wrapper, hostEmail };
}

export async function saveFlagPhotos(env: Env, eventId: number, enabled: boolean): Promise<void> {
  await env.DB.prepare("UPDATE events SET flag_photos = ? WHERE id = ?").bind(enabled ? 1 : 0, eventId).run();
}

// Claims the hour's one email in a single write, so two photos flagged together can't both send it. Null when it's taken.
export async function claimFlagEmail(env: Env, eventId: number, now: number): Promise<FlaggedEvent | null> {
  const row = await env.DB.prepare(
    "UPDATE events SET flag_emailed_at = ?2 WHERE id = ?1 AND (flag_emailed_at IS NULL OR flag_emailed_at <= ?3) RETURNING name, wrapper, host_email",
  )
    .bind(eventId, now, now - EMAIL_INTERVAL_MS)
    .first();
  return row ? parseFlaggedEvent(row) : null;
}

export async function releaseFlagEmail(env: Env, eventId: number, claimedAt: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET flag_emailed_at = NULL WHERE id = ? AND flag_emailed_at = ?").bind(eventId, claimedAt).run();
}
