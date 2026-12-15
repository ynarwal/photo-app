import { EVENT_LIFETIME_MS, newShareToken } from "../../core/event";

export async function insertEvent(env: Env, host: string, name: string, date: string, justMe: boolean): Promise<number> {
  const now = Date.now();
  const created = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me, plan) VALUES (?, ?, ?, ?, ?, ?, ?, 'free') RETURNING id",
  )
    .bind(host, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS, justMe ? 1 : 0)
    .first<{ id: number }>();
  return created!.id;
}
