import { newShareToken } from "../../../core/event";
import { parseZipLink, type ZipLink, type ZipRequest } from "../zip-link";

export async function saveZipLink(env: Env, eventId: number, { viewer, isHost, photoIds }: ZipRequest, expiresAt: number): Promise<string> {
  const token = newShareToken();
  await env.DB.prepare("INSERT INTO zip_links (token, event_id, guest_id, sees_everyone, is_host, photo_ids, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(token, eventId, viewer.guestId, viewer.everyone ? 1 : 0, isHost ? 1 : 0, photoIds && photoIds.join(","), expiresAt)
    .run();
  return token;
}

export async function findZipLink(env: Env, token: string): Promise<ZipLink | null> {
  const link = await env.DB.prepare("SELECT * FROM zip_links WHERE token = ? AND expires_at > ?").bind(token, Date.now()).first();
  return link && parseZipLink(link);
}

// R2 answers six requests at a time, so asking about this few photos is one short wait however big the event is.
const LOOKUPS_AT_ONCE = 6;

export async function originalSizes(env: Env, eventId: number, photoIds: string[]): Promise<Map<string, number>> {
  const prefix = `events/${eventId}/`;
  const sizes = new Map<string, number>();
  if (photoIds.length <= LOOKUPS_AT_ONCE) {
    const originals = await Promise.all(photoIds.map((id) => env.PHOTOS.head(`${prefix}${id}/original`)));
    for (const [i, id] of photoIds.entries()) {
      const original = originals[i];
      if (original) sizes.set(id, original.size);
    }
    return sizes;
  }
  return allOriginalSizes(env, eventId);
}

export async function allOriginalSizes(env: Env, eventId: number): Promise<Map<string, number>> {
  const prefix = `events/${eventId}/`;
  const sizes = new Map<string, number>();
  let page: R2Objects | null = null;
  do {
    page = await env.PHOTOS.list(page?.truncated ? { prefix, cursor: page.cursor } : { prefix });
    for (const object of page.objects) {
      const [id, kind] = object.key.slice(prefix.length).split("/");
      if (kind === "original" && id) sizes.set(id, object.size);
    }
  } while (page.truncated);
  return sizes;
}
