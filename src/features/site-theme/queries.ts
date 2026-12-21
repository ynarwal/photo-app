export function readSiteFile(env: Env, siteId: number, file: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(`sites/${siteId}/${file}`);
}
