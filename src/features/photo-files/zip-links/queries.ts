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
