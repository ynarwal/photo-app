export type GuestFaces = { enabled: boolean; opted: boolean };

export async function saveFaces(env: Env, eventId: number, enabled: number): Promise<void> {
  await env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ?").bind(enabled, eventId).run();
}

// False when the event has faces turned off, and then nothing is saved.
export async function saveFaceOptin(env: Env, eventId: number, guestId: string, optin: boolean): Promise<boolean> {
  const change = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) SELECT id, ?, ? FROM events WHERE id = ? AND faces_enabled = 1 ON CONFLICT (event_id, guest_id) DO NOTHING").bind(guestId, Date.now(), eventId)
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = (SELECT id FROM events WHERE id = ? AND faces_enabled = 1) AND guest_id = ?").bind(eventId, guestId);
  const [enabled] = await env.DB.batch([env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(eventId), change]);
  return enabled?.results.length === 1;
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
