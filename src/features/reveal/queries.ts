import type { Reveal } from "../../core/reveal";

export async function saveReveal(env: Env, eventId: number, reveal: Reveal): Promise<void> {
  await env.DB.prepare("UPDATE events SET reveal_mode = ?, reveal_at = ? WHERE id = ?")
    .bind(reveal.mode, reveal.mode === "at" ? reveal.at : null, eventId)
    .run();
}

export function othersCountStatement(env: Env, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?1 AND approved = 1 AND held = 0 AND guest_id IS NOT ?2 AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?2)").bind(eventId, guestId);
}

export function othersCount(result: D1Result): number {
  const row = result.results[0];
  const count = typeof row === "object" && row !== null && "n" in row ? row.n : null;
  if (typeof count !== "number") throw new Error("The count of other guests' photos has no count");
  return count;
}
