export function readSiteFile(env: Env, siteId: number, file: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(`sites/${siteId}/${file}`);
}

// The site's newest theme as saved, unparsed.
export async function loadLiveThemeJson(env: Env, siteId: number): Promise<string | null> {
  const row = await env.DB.prepare("SELECT theme FROM site_themes WHERE site_id = ? ORDER BY version DESC LIMIT 1").bind(siteId).first();
  const theme = row?.["theme"];
  return typeof theme === "string" ? theme : null;
}
