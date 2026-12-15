import { FROM_ADDRESS } from "./auth";
import { emailBody, type EmailContent } from "./email";
import { SHARE_ORIGIN, formatCount } from "./html";

export const FREE_LIMIT = 10;
const NEAR_FREE_LIMIT = 8;

export type Plan = "before_pricing" | "free" | "guests_25" | "guests_50" | "guests_100" | "guests_250" | "guests_500";

export const GUEST_LIMITS: Record<Plan, number | null> = {
  before_pricing: null,
  free: FREE_LIMIT,
  guests_25: 25,
  guests_50: 50,
  guests_100: 100,
  guests_250: 250,
  guests_500: 500,
};

// The slideshow, the guestbook and the host controls (approval, a password or invite-only, and the surprise reveal)
// come with a paid plan. Events made before pricing keep them.
export function hasPaidFeatures(plan: Plan): boolean {
  return plan !== "free";
}

export function paidPlanOnly(): Response {
  return new Response("Approval, a password, invite-only and the surprise reveal come with a paid plan.", { status: 403, headers: { "content-type": "text/plain" } });
}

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
  await emailHostAtLimits(env, eventId);
  const row = ranked!.results[0] as { plan: Plan; ahead: number } | undefined;
  if (!row) return "shown";
  const limit = GUEST_LIMITS[row.plan] ?? null;
  const isPastLimit = limit !== null && row.ahead >= limit;
  return isPastLimit ? "held" : "shown";
}

type LimitEvent = { id: number; name: string; wrapper: string; host_email: string };

// Claims the email in the same write that checks the count, so two guests arriving together can't both send it.
function claimLimitEmail(env: Env, eventId: number, column: "near_limit_emailed_at" | "past_limit_emailed_at", minGuests: number) {
  return env.DB.prepare(
    `UPDATE events SET ${column} = ?3 WHERE id = ?1 AND plan = 'free' AND ${column} IS NULL
      AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1) >= ?2
      RETURNING id, name, wrapper, host_email`,
  ).bind(eventId, minGuests, Date.now());
}

type HostEmail = { to: string; subject: string; content: EmailContent };

const UPGRADE_LINE = "Upgrade from your phone and everyone sees every photo, and the event is kept for a year. You pay once, with no subscription.";

function upgradeButton(event: LimitEvent): EmailContent["button"] {
  return { label: "Upgrade your event", url: `${SHARE_ORIGIN}/host/events/${event.id}/upgrade` };
}

function nearLimitEmail(event: LimitEvent): HostEmail {
  return {
    to: event.host_email,
    subject: `${event.name} has ${NEAR_FREE_LIMIT} guests, close to the free limit`,
    content: {
      preheader: `A free event includes ${FREE_LIMIT} guests.`,
      eventName: event.name,
      wrapper: event.wrapper,
      paragraphs: [
        `${NEAR_FREE_LIMIT} guests have now added photos or notes to "${event.name}". A free event includes ${FREE_LIMIT} guests.`,
        `Nobody is turned away after that. Guests past the ${FREE_LIMIT}th can still join and add photos, but their photos are held for you, and other guests won't see them.`,
        UPGRADE_LINE,
      ],
      button: upgradeButton(event),
    },
  };
}

function pastLimitEmail(event: LimitEvent): HostEmail {
  return {
    to: event.host_email,
    subject: `New guests' photos at ${event.name} are being held for you`,
    content: {
      preheader: `${event.name} has passed the free limit of ${FREE_LIMIT} guests.`,
      eventName: event.name,
      wrapper: event.wrapper,
      paragraphs: [
        `More than ${FREE_LIMIT} guests have now added photos to "${event.name}", which is past the free limit.`,
        "New guests can still join and add photos. Their photos are held for you: only you can see them, along with the guest who took each one.",
        UPGRADE_LINE,
      ],
      button: upgradeButton(event),
    },
  };
}

// Emails the host of a free event once when it reaches 8 guests and once when it passes 10. Call after counting a guest.
// A failed send is dropped rather than failing the guest's upload.
export async function emailHostAtLimits(env: Env, eventId: number): Promise<void> {
  const [near, past] = await env.DB.batch<LimitEvent>([
    claimLimitEmail(env, eventId, "near_limit_emailed_at", NEAR_FREE_LIMIT),
    claimLimitEmail(env, eventId, "past_limit_emailed_at", FREE_LIMIT + 1),
  ]);
  const emails = [...near!.results.map(nearLimitEmail), ...past!.results.map(pastLimitEmail)];
  for (const email of emails) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: FROM_ADDRESS, to: email.to, subject: email.subject, ...emailBody(email.content) }),
    }).catch(() => null);
  }
}
