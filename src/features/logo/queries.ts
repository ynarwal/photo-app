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

// Only the current logo's file is kept, so an old id finds nothing.
export function readLogo(env: Env, eventId: number, logo: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(logoKey(eventId, logo));
}
