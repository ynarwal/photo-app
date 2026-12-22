// The most addresses Resend takes in one email.
const RECIPIENTS_MAX = 50;

function parseEmail(row: Record<string, unknown>): string {
  if (typeof row.email !== "string") throw new Error("An event's recipient has no email");
  return row.email;
}

// The event's creator, or the company's current members once the creator has left the company.
export async function findHostRecipients(env: Env, eventId: number): Promise<string[]> {
  const found = await env.DB.prepare(
    `WITH event AS (
       SELECT host_email, site_id, site_id IS NULL OR EXISTS (SELECT 1 FROM site_members WHERE site_members.site_id = events.site_id AND site_members.email = events.host_email) AS creator_runs_it
       FROM events WHERE id = ?1
     )
     SELECT host_email AS email FROM event WHERE creator_runs_it
     UNION ALL
     SELECT site_members.email FROM event JOIN site_members ON site_members.site_id = event.site_id WHERE NOT creator_runs_it
     LIMIT ?2`,
  )
    .bind(eventId, RECIPIENTS_MAX)
    .all();
  return found.results.map(parseEmail);
}
