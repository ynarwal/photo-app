export async function approvePhotos(env: Env, eventId: number, target: string): Promise<number> {
  const approved = await env.DB.prepare("UPDATE photos SET approved = 1 WHERE event_id = ? AND approved = 0 AND (? = 'all' OR id = ?)")
    .bind(eventId, target, target)
    .run();
  return approved.meta.changes;
}

export async function isPending(env: Env, eventId: number, photoId: string): Promise<boolean> {
  const pending = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND approved = 0").bind(photoId, eventId).first();
  return pending !== null;
}

export async function resolveReports(env: Env, eventId: number, photoId: string): Promise<number> {
  const kept = await env.DB.prepare(
    "UPDATE photo_reports SET resolved_at = ? WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?) AND resolved_at IS NULL",
  )
    .bind(Date.now(), photoId, eventId)
    .run();
  return kept.meta.changes;
}
