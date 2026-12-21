import { withSiteTheme } from "../../core/queries";
import type { SiteTheme } from "../../core/theme";

const EMAIL_INTERVAL_MS = 60 * 60 * 1000;

export type FlaggedEvent = { name: string; wrapper: string; hostEmail: string; site_id: number | null; site_origin: string | null; site_theme: SiteTheme | null };

function parseFlaggedEvent(row: Record<string, unknown>): FlaggedEvent {
  const { name, wrapper, host_email: hostEmail, site_id, site_origin, site_theme } = row;
  const hasTypes = typeof name === "string" && typeof wrapper === "string" && typeof hostEmail === "string";
  const hasSiteTypes = (site_id === null || typeof site_id === "number") && (site_origin === null || typeof site_origin === "string") && (site_theme === null || typeof site_theme === "string");
  if (!hasTypes || !hasSiteTypes) throw new Error("A flagged photo's event has a column of the wrong type");
  return { name, wrapper, hostEmail, ...withSiteTheme({ site_id, site_origin, site_theme }) };
}

export async function saveFlagPhotos(env: Env, eventId: number, enabled: boolean): Promise<void> {
  await env.DB.prepare("UPDATE events SET flag_photos = ? WHERE id = ?").bind(enabled ? 1 : 0, eventId).run();
}

// Claims the hour's one email in a single write, so two photos flagged together can't both send it. Null when it's taken.
export async function claimFlagEmail(env: Env, eventId: number, now: number): Promise<FlaggedEvent | null> {
  const row = await env.DB.prepare(
    `UPDATE events SET flag_emailed_at = ?2 WHERE id = ?1 AND (flag_emailed_at IS NULL OR flag_emailed_at <= ?3)
      RETURNING name, wrapper, host_email, site_id, (SELECT 'https://' || hostname FROM site_hostnames WHERE site_hostnames.site_id = events.site_id AND is_primary = 1) AS site_origin,
        CASE WHEN plan = 'free' OR site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = events.site_id ORDER BY version DESC LIMIT 1) END AS site_theme`,
  )
    .bind(eventId, now, now - EMAIL_INTERVAL_MS)
    .first();
  return row ? parseFlaggedEvent(row) : null;
}

export async function releaseFlagEmail(env: Env, eventId: number, claimedAt: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET flag_emailed_at = NULL WHERE id = ? AND flag_emailed_at = ?").bind(eventId, claimedAt).run();
}
