import { EVENT_LIFETIME_MS, KEPT_FOR_DATE_SQL, newShareToken } from "../../core/event";
import type { EventsRow, SitesRow } from "../../core/db-rows.generated";
import type { EventDates } from "./event-dates";

export type MemberSite = Pick<SitesRow, "id" | "name">;

function parseMemberSite(row: Record<string, unknown>): MemberSite[] {
  const { id, name } = row;
  return typeof id === "number" && typeof name === "string" ? [{ id, name }] : [];
}

export async function findMemberSites(env: Env, tokenHash: string): Promise<MemberSite[]> {
  const sites = await env.DB.prepare("SELECT sites.id, sites.name FROM site_members JOIN sites ON sites.id = site_members.site_id WHERE site_members.email = (SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?) ORDER BY sites.id")
    .bind(tokenHash, Date.now())
    .all();
  return sites.results.flatMap(parseMemberSite);
}

export async function insertEvent(env: Env, host: string, name: string, { date, endDate }: EventDates, justMe: boolean, site: MemberSite | null): Promise<number> {
  const now = Date.now();
  const created = await env.DB.prepare(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me, plan, site_id, end_date)
      SELECT ?1, ?2, event_date, ?4, created_at, MAX(?6, ${KEPT_FOR_DATE_SQL}), ?7, 'free', ?8, ?9 FROM (SELECT ?3 AS event_date, ?5 AS created_at) RETURNING id`,
  )
    .bind(host, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS, justMe ? 1 : 0, site?.id ?? null, endDate)
    .first<Pick<EventsRow, "id">>();
  return created!.id;
}
