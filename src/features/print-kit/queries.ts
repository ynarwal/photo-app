import { siteTheme } from "../../core/queries";
import type { SiteTheme } from "../../core/theme";

export async function saveKitLine(env: Env, eventId: number, line: string | null): Promise<void> {
  await env.DB.prepare("UPDATE events SET kit_line = ? WHERE id = ?").bind(line, eventId).run();
}

export async function loadSiteTheme(env: Env, siteId: number): Promise<SiteTheme | null> {
  const row = await env.DB.prepare("SELECT theme FROM site_themes WHERE site_id = ? ORDER BY version DESC LIMIT 1").bind(siteId).first();
  const theme = row?.theme;
  return typeof theme === "string" ? siteTheme(siteId, theme) : null;
}
