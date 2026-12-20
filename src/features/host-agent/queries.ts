export const HOST_DAILY_CALLS = 50;
// At the longest conversation this stays inside Workers AI's free daily allowance, by estimate. See docs/host-agent.md.
export const SITE_DAILY_CALLS = 90;

// Counts one call to the model, or returns false when the host or the whole site has used up the day's calls.
export async function claimAgentCall(env: Env, hostEmail: string, now: number): Promise<boolean> {
  const day = new Date(now).toISOString().slice(0, 10);
  const [, claim] = await env.DB.batch([
    env.DB.prepare("DELETE FROM agent_calls WHERE day < ?").bind(day),
    env.DB.prepare(
      `INSERT INTO agent_calls (day, host_email, calls)
      SELECT ?1, ?2, 1 WHERE (SELECT COALESCE(SUM(calls), 0) FROM agent_calls WHERE day = ?1) < ?3
      ON CONFLICT (day, host_email) DO UPDATE SET calls = calls + 1 WHERE calls < ?4
      RETURNING calls`,
    ).bind(day, hostEmail, SITE_DAILY_CALLS, HOST_DAILY_CALLS),
  ]);
  if (!claim) throw new Error("D1 batch returned fewer results than statements");
  return claim.results.length === 1;
}
