import { formatCount } from "./html";

export type Plan = "before_pricing" | "free" | "guests_25" | "guests_50" | "guests_100" | "guests_250" | "guests_500";

export const GUEST_LIMITS: Record<Plan, number | null> = {
  before_pricing: null,
  free: 10,
  guests_25: 25,
  guests_50: 50,
  guests_100: 100,
  guests_250: 250,
  guests_500: 500,
};

// "Free · 3 of 10 guests". Events made before pricing have no limit, so they keep the plain count.
export function planLine(plan: Plan, counted: number, plainCount: string): string {
  const limit = GUEST_LIMITS[plan];
  if (limit === null) return `Made before pricing · ${plainCount}`;
  const label = plan === "free" ? "Free" : "Paid";
  return `${label} · ${formatCount(counted)} of ${formatCount(limit)} guests`;
}

// A guest counts once, the first time they add a photo or a guestbook note. The host never counts.
export function countGuest(env: Env, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare("INSERT OR IGNORE INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, guestId, Date.now());
}

// Counts a guest adding a photo, and says whether their photos are held for the host because the plan's limit was
// already reached when they were first counted. The first guests up to the limit are never held.
export async function countUploader(env: Env, eventId: number, guestId: string): Promise<"shown" | "held"> {
  const [, ranked] = await env.DB.batch([
    countGuest(env, eventId, guestId),
    env.DB.prepare(
      `SELECT plan, (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1
          AND rowid < (SELECT rowid FROM event_guests WHERE event_id = ?1 AND guest_id = ?2)) AS ahead
        FROM events WHERE id = ?1`,
    ).bind(eventId, guestId),
  ]);
  const row = ranked!.results[0] as { plan: Plan; ahead: number } | undefined;
  if (!row) return "shown";
  const limit = GUEST_LIMITS[row.plan] ?? null;
  const isPastLimit = limit !== null && row.ahead >= limit;
  return isPastLimit ? "held" : "shown";
}
