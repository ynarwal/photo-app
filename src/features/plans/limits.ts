import { CLIP_ROOM } from "../../core/photos";
import { emailBody, emailCompany, type EmailContent } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { withSiteTheme } from "../../core/queries";
import type { Plan } from "../../core/event";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { formatCount, SHARE_ORIGIN } from "../../core/html";
import { claimLimitEmails, countAndRankGuest, type LimitEvent, type TierLimitEvent } from "./queries";
import { releaseLimitEmail, releasePhotoLimitEmail, takeFailedLimitEmails, type LimitEmailClaim } from "./limit-retry/queries";
import { claimPhotoLimitEmail } from "./photo-limit/queries";
import { FREE_LIMIT, GUEST_LIMITS, NEAR_FREE_LIMIT, nearPhotoLimit, PHOTO_LIMITS, upgradeOffers } from "./tiers";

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

type HostEmail = { eventId: number; subject: string; content: EmailContent };

const UPGRADE_LINE = `Upgrade from your phone and everyone sees every photo, and the event is kept for ${PAID_KEPT_DAYS} days after its last day. You pay once, with no subscription.`;

function upgradeButton(event: LimitEvent): EmailContent["button"] {
  return { label: "Upgrade your event", url: `${SHARE_ORIGIN}/host/events/${event.id}/upgrade` };
}

function nearLimitEmail(event: LimitEvent): HostEmail {
  return {
    eventId: event.id,
    subject: `Close to the free limit: ${event.name}`,
    content: {
      preheader: `A free event includes ${FREE_LIMIT} guests.`,
      eventName: event.name,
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
    eventId: event.id,
    subject: `Photos held for you: ${event.name}`,
    content: {
      preheader: `${event.name} has passed the free limit of ${FREE_LIMIT} guests.`,
      eventName: event.name,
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
    eventId: event.id,
    subject: `Photos held for you: ${event.name}`,
    content: {
      preheader: `${event.name} has passed its plan’s ${event.guests} guests.`,
      eventName: event.name,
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
// its claim is released so the next guest's contribution, or retryFailedLimitEmails, tries again.
export async function emailHostAtLimits(env: Env, eventId: number): Promise<void> {
  const { near, past, pastTier } = await claimLimitEmails(env, eventId);
  const emails: { email: HostEmail; claim: LimitEmailClaim }[] = [
    ...near.map((event) => ({ email: nearLimitEmail(event), claim: { kind: "near" as const, eventId } })),
    ...past.map((event) => ({ email: pastLimitEmail(event), claim: { kind: "past" as const, eventId } })),
    ...pastTier.map((event) => ({ email: pastTierEmail(event), claim: { kind: "tier" as const, eventId, plan: event.plan } })),
  ];
  for (const { email, claim } of emails) {
    const isSent = await sendLimitEmail(env, email);
    if (!isSent) await releaseLimitEmail(env, claim);
  }
}

// Tries again the limit emails that failed to send, so the host hears even when no other guest or photo arrives.
// The claims still decide what goes, so an email that got through since, or is about a plan the event has left, is never sent.
export async function retryFailedLimitEmails(env: Env): Promise<void> {
  for (const { eventId, plan } of await takeFailedLimitEmails(env)) {
    await emailHostAtLimits(env, eventId);
    await emailHostNearPhotoLimit(env, eventId, plan);
  }
}

async function sendLimitEmail(env: Env, { eventId, subject, content }: HostEmail): Promise<boolean> {
  const cover = await findEmailCover(env, eventId);
  return sendHostEmail(env, "guest-limit", eventId, { subject, ...emailBody({ ...content, cover }) }).catch(() => false);
}

// What to tell someone adding a photo to an event that has no room for it, or null when it has.
export function fullEventMessage(plan: Plan, photoCount: number): string | null {
  const limit = PHOTO_LIMITS[plan];
  if (limit === null || photoCount < limit) return null;
  return `This event is full, with ${formatCount(limit)} photos. The host can ${waysToMakeRoom(plan)} to make room.`;
}

function waysToMakeRoom(plan: Plan): string {
  return upgradeOffers(plan).length > 0 ? "upgrade it or delete photos" : "delete photos";
}

// The same for a clip, which can be turned away while there is still room for a few photos.
export function noRoomForClipMessage(plan: Plan, photoCount: number): string | null {
  const limit = PHOTO_LIMITS[plan];
  if (limit === null || photoCount + CLIP_ROOM <= limit) return null;
  return `This event has no room for another video. The host can ${waysToMakeRoom(plan)} to make room.`;
}

export function isNearPhotoLimit(plan: Plan, photoCount: number): boolean {
  const limit = PHOTO_LIMITS[plan];
  return limit !== null && photoCount >= nearPhotoLimit(limit);
}

// Emails the host once per plan when the event has used most of its room for photos. Call after storing a photo.
export async function emailHostNearPhotoLimit(env: Env, eventId: number, plan: Plan): Promise<void> {
  const limit = PHOTO_LIMITS[plan];
  if (limit === null) return;
  const near = nearPhotoLimit(limit);
  const event = await claimPhotoLimitEmail(env, eventId, plan, near);
  if (!event) return;
  const canUpgrade = upgradeOffers(plan).length > 0;
  const email: HostEmail = {
    eventId: event.id,
    subject: `Running out of room for photos: ${event.name}`,
    content: {
      preheader: `Your event can hold ${formatCount(limit)} photos.`,
      eventName: event.name,
      company: emailCompany(withSiteTheme(event)),
      paragraphs: [
        `"${event.name}" has reached ${formatCount(near)} photos, and your plan holds ${formatCount(limit)}.`,
        "Once it’s full, nobody can add another photo until there’s room. The photos already there are safe.",
        canUpgrade ? "To make room, move up to a bigger plan or delete photos you don’t need." : "You’re on the biggest plan, so to make room, delete photos you don’t need.",
      ],
      button: canUpgrade ? upgradeButton(event) : { label: "Open your event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
    },
  };
  const isSent = await sendLimitEmail(env, email);
  if (!isSent) await releasePhotoLimitEmail(env, eventId, plan);
}
