import { earlyRead } from "../../core/early-reads";
import { toAlbumName, type AlbumName } from "./shelf";

export const albumNames = earlyRead(loadAlbumNames);

async function loadAlbumNames(env: Env, eventId: number): Promise<AlbumName[]> {
  const rows = await env.DB.prepare("SELECT id, name, challenge_position IS NOT NULL AS is_challenge FROM albums WHERE event_id = ? ORDER BY id").bind(eventId).all();
  return rows.results.map(toAlbumName);
}
