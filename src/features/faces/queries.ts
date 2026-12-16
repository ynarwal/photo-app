export type GuestFaces = { enabled: boolean; opted: boolean };

export async function saveFaces(env: Env, eventId: number, enabled: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ?").bind(enabled, eventId).run();
}

export async function hasFacesEnabled(env: Env, eventId: number): Promise<boolean> {
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(eventId).first();
  return enabled !== null;
}

export async function saveFaceOptin(env: Env, eventId: number, guestId: string, optin: boolean): Promise<void> {
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(eventId, guestId, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(eventId, guestId);
  await statement.run();
}

export function guestFacesStatement(env: Env, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare(
    "SELECT faces_enabled AS enabled, EXISTS (SELECT 1 FROM face_optins WHERE event_id = events.id AND guest_id = ?) AS opted FROM events WHERE id = ?",
  ).bind(guestId, eventId);
}

export function guestFaces(result: D1Result): GuestFaces {
  const row = result.results[0];
  const isRow = typeof row === "object" && row !== null && "enabled" in row && "opted" in row;
  return { enabled: isRow && row.enabled === 1, opted: isRow && row.opted === 1 };
}
