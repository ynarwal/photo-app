import { formatCount } from "./html";

export type Plan = "before_pricing" | "free" | "guests_25" | "guests_50" | "guests_100" | "guests_250" | "guests_500";

const GUEST_LIMITS: Record<Plan, number | null> = {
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
