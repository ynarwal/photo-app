import { emailBody, emailCompany, sendEmail, type EmailContent } from "../../core/email";
import { withSiteTheme } from "../../core/queries";
import { SHARE_ORIGIN } from "../../core/html";
import { claimLimitEmails, countAndRankGuest, releaseLimitEmail, type LimitEmailClaim, type LimitEvent, type TierLimitEvent } from "./queries";
import { FREE_LIMIT, GUEST_LIMITS, NEAR_FREE_LIMIT } from "./tiers";

// Counts a guest adding a photo, and says whether their photos are held for the host because the plan's limit was
// already reached when they were first counted. The first guests up to the limit are never held.
// Only a newly counted guest changes the count, so only they can trip a limit email, and only on a plan with a limit.
// The caller sends the emails with emailHostAtLimits after the response when canTripLimitEmail is true.
export async function countUploader(env: Env, eventId: number, guestId: string): Promise<{ visibility: "shown" | "held"; canTripLimitEmail: boolean }> {
  const row = await countAndRankGuest(env, eventId, guestId);
  if (!row) return { visibility: "shown", canTripLimitEmail: false };
  const limit = GUEST_LIMITS[row.plan] ?? null;
  const canTripLimitEmail = row.isNew && limit !== null;
  const isPastLimit = limit !== null && row.ahead >= limit;
  return { visibility: isPastLimit ? "held" : "shown", canTripLimitEmail };
}

type HostEmail = { to: string; subject: string; content: EmailContent };

const UPGRADE_LINE = "Upgrade from your phone and everyone sees every photo, and the event is kept for a year. You pay once, with no subscription.";

function upgradeButton(event: LimitEvent): EmailContent["button"] {
  return { label: "Upgrade your event", url: `${SHARE_ORIGIN}/host/events/${event.id}/upgrade` };
}

function nearLimitEmail(event: LimitEvent): HostEmail {
  return {
    to: event.host_email,
    subject: `Close to the free limit: ${event.name}`,
    content: {
      preheader: `A free event includes ${FREE_LIMIT} guests.`,
      eventName: event.name,
      wrapper: event.wrapper,
      paragraphs: [
        `${NEAR_FREE_LIMIT} guests have now added photos or notes to "${event.name}". A free event includes ${FREE_LIMIT} guests.`,
        `Nobody is turned away after that. Guests past the ${FREE_LIMIT}th can still join and add photos, but their photos are held for you, and other guests won’t see them.`,
        UPGRADE_LINE,
      ],
      button: upgradeButton(event),
    },
  };
}

function pastLimitEmail(event: LimitEvent): HostEmail {
  return {
    to: event.host_email,
    subject: `Photos held for you: ${event.name}`,
    content: {
      preheader: `${event.name} has passed the free limit of ${FREE_LIMIT} guests.`,
      eventName: event.name,
      wrapper: event.wrapper,
      paragraphs: [
        `More than ${FREE_LIMIT} guests have now added photos or notes to "${event.name}", which is past the free limit.`,
        "New guests can still join and add photos. Their photos are held for you: only you can see them, along with the guest who took each one.",
        UPGRADE_LINE,
      ],
      button: upgradeButton(event),
    },
  };
}

function pastTierEmail(event: TierLimitEvent): HostEmail {
  return {
    to: event.host_email,
    subject: `Photos held for you: ${event.name}`,
    content: {
      preheader: `${event.name} has passed its plan’s ${event.guests} guests.`,
      eventName: event.name,
      wrapper: event.wrapper,
      company: emailCompany(withSiteTheme(event)),
      paragraphs: [
        `More than ${event.guests} guests have now added photos or notes to "${event.name}". Your plan includes ${event.guests} guests.`,
        "Nobody was turned away. Photos from the newer guests are held for you: only you can see them, along with the guest who took each one. Other guests can’t see them yet.",
        "Move up to a bigger plan from your phone and everyone sees every photo. You pay only the difference from what you’ve already paid.",
      ],
      button: upgradeButton(event),
    },
  };
}

// Emails the host of a free event once when it reaches 8 guests and once when it passes 10, and the host of a paid event
// once each time it passes its tier's limit. Call after counting a guest. A failed send never fails the guest's upload;
// its claim is released so the next guest's contribution tries again.
export async function emailHostAtLimits(env: Env, eventId: number): Promise<void> {
  const { near, past, pastTier } = await claimLimitEmails(env, eventId);
  const emails: { email: HostEmail; claim: LimitEmailClaim }[] = [
    ...near.map((event) => ({ email: nearLimitEmail(event), claim: { kind: "near" as const, eventId } })),
    ...past.map((event) => ({ email: pastLimitEmail(event), claim: { kind: "past" as const, eventId } })),
    ...pastTier.map((event) => ({ email: pastTierEmail(event), claim: { kind: "tier" as const, eventId, plan: event.plan } })),
  ];
  for (const { email, claim } of emails) {
    const message = { to: email.to, subject: email.subject, ...emailBody(email.content) };
    const isSent = await sendEmail(env, "guest-limit", message).catch(() => false);
    if (!isSent) await releaseLimitEmail(env, claim);
  }
}
