function logoKey(eventId: number, logo: string): string {
  return `events/${eventId}/logo/${logo}`;
}

// Stores the new logo before pointing the event at it, then drops the old file.
export async function saveLogo(env: Env, eventId: number, previous: string | null, logo: string, file: File): Promise<void> {
  await env.PHOTOS.put(logoKey(eventId, logo), file.stream(), { httpMetadata: { contentType: file.type } });
  await env.DB.prepare("UPDATE events SET logo = ? WHERE id = ?").bind(logo, eventId).run();
  if (previous) await env.PHOTOS.delete(logoKey(eventId, previous));
}

export async function removeLogo(env: Env, eventId: number, previous: string | null): Promise<void> {
  await env.DB.prepare("UPDATE events SET logo = NULL WHERE id = ?").bind(eventId).run();
  if (previous) await env.PHOTOS.delete(logoKey(eventId, previous));
}

// Copies a saved logo onto an event that has none. One the host added meanwhile wins, and the copy is dropped.
export async function addLogoIfNone(env: Env, eventId: number, logo: string, saved: R2ObjectBody): Promise<void> {
  await env.PHOTOS.put(logoKey(eventId, logo), await saved.arrayBuffer(), { httpMetadata: saved.httpMetadata ?? {} });
  const added = await env.DB.prepare("UPDATE events SET logo = ? WHERE id = ? AND logo IS NULL").bind(logo, eventId).run();
  if (added.meta.changes === 0) await env.PHOTOS.delete(logoKey(eventId, logo));
}

// Only the current logo's file is kept, so an old id finds nothing.
export function readLogo(env: Env, eventId: number, logo: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(logoKey(eventId, logo));
}

export function logoStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT logo FROM events WHERE id = ?").bind(eventId);
}

export function eventLogo(result: D1Result): string | null {
  const row = result.results[0];
  const logo = typeof row === "object" && row !== null && "logo" in row ? row.logo : undefined;
  const isLogo = typeof logo === "string" || logo === null;
  if (!isLogo) throw new Error("The event's logo row has no logo column");
  return logo;
}
