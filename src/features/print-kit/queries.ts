export async function saveKitLine(env: Env, eventId: number, line: string | null): Promise<void> {
  await env.DB.prepare("UPDATE events SET kit_line = ? WHERE id = ?").bind(line, eventId).run();
}
