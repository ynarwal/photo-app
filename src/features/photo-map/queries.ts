import { IS_PHOTO_SQL } from "../../core/photos";
import type { LocatedPhotos } from "./views";

export async function savePhotoMap(env: Env, eventId: number, enabled: boolean): Promise<void> {
  await env.DB.prepare("UPDATE events SET photo_map = ? WHERE id = ?").bind(enabled ? 1 : 0, eventId).run();
}

export function locatedPhotosStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare(`SELECT COUNT(*) AS total, COUNT(latitude) AS located FROM photos WHERE event_id = ? AND ${IS_PHOTO_SQL}`).bind(eventId);
}

export function locatedPhotos(result: D1Result): LocatedPhotos {
  const row: unknown = result.results[0];
  const hasColumns = typeof row === "object" && row !== null && "total" in row && "located" in row;
  if (!hasColumns) throw new Error("The count of photos with a location is missing a column");
  const { total, located } = row;
  const hasTypes = typeof total === "number" && typeof located === "number";
  if (!hasTypes) throw new Error("The count of photos with a location has a column of the wrong type");
  return { total, located };
}
