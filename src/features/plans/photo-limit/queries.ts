import type { Plan } from "../../../core/event";

export type PhotoLimitEvent = { id: number; name: string; wrapper: string; host_email: string; plan: Plan; site_id: number | null; site_origin: string | null; site_theme: string | null };

function parsePhotoLimitEvent(row: Record<string, unknown>, plan: Plan): PhotoLimitEvent {
  const { id, name, wrapper, host_email: hostEmail } = row;
  const hasTypes = typeof id === "number" && typeof name === "string" && typeof wrapper === "string" && typeof hostEmail === "string";
  if (!hasTypes) throw new Error("An event near its photo limit has a column of the wrong type");
  const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);
  const siteId = typeof row.site_id === "number" ? row.site_id : null;
  return { id, name, wrapper, host_email: hostEmail, plan, site_id: siteId, site_origin: textOrNull(row.site_origin), site_theme: textOrNull(row.site_theme) };
}

// Remembers which plan was emailed, so the host hears once per plan. Null when they already have, or there are fewer photos.
export async function claimPhotoLimitEmail(env: Env, eventId: number, plan: Plan, minPhotos: number): Promise<PhotoLimitEvent | null> {
  const row = await env.DB.prepare(
    `UPDATE events SET photo_limit_emailed_plan = plan WHERE id = ?1 AND plan = ?2
      AND photo_limit_emailed_plan IS NOT plan
      AND (SELECT COUNT(*) FROM photos WHERE event_id = ?1) >= ?3
      RETURNING id, name, wrapper, host_email, site_id,
        (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin,
        CASE WHEN plan = 'free' OR site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = events.site_id ORDER BY version DESC LIMIT 1) END AS site_theme`,
  ).bind(eventId, plan, minPhotos).first();
  return row ? parsePhotoLimitEvent(row, plan) : null;
}

// Undoes a claim whose email failed to send, so the next photo claims and tries it again.
export async function releasePhotoLimitEmail(env: Env, eventId: number, plan: Plan): Promise<void> {
  await env.DB.prepare("UPDATE events SET photo_limit_emailed_plan = NULL WHERE id = ?1 AND photo_limit_emailed_plan = ?2").bind(eventId, plan).run();
}
