import type { Reveal } from "../../core/reveal";

export async function saveReveal(env: Env, eventId: number, reveal: Reveal): Promise<void> {
  await env.DB.prepare("UPDATE events SET reveal_mode = ?, reveal_at = ? WHERE id = ?")
    .bind(reveal.mode, reveal.mode === "at" ? reveal.at : null, eventId)
    .run();
}
