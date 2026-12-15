import type { Wrapper } from "../../core/layout";

export async function saveWrapper(env: Env, eventId: number, wrapper: Wrapper): Promise<void> {
  await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ?").bind(wrapper, eventId).run();
}
