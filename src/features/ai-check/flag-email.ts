import { emailBody, emailCompany } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { SHARE_ORIGIN } from "../../core/html";
import type { Flag } from "./check";
import { claimFlagEmail, releaseFlagEmail } from "./queries";

const REASONS: Record<Flag, string> = {
  nudity: "The AI check thinks it may show nudity.",
  suggestive: "The AI check thinks it may be sexually suggestive.",
  violence: "The AI check thinks it may show violence.",
  hate: "The AI check thinks it may show a hate symbol.",
  unchecked: "The AI check couldn’t look at it.",
};

// Emails the host that a photo waits for them, at most once an hour per event. A failed send gives the hour back.
export async function emailHostAboutFlag(env: Env, eventId: number, flag: Flag, now = Date.now()): Promise<void> {
  const event = await claimFlagEmail(env, eventId, now);
  if (!event) return;
  const cover = await findEmailCover(env, eventId, now);
  const isSent = await sendHostEmail(env, "flagged-photo", eventId, {
    subject: `A photo is waiting for you: ${event.name}`,
    ...emailBody({
      preheader: REASONS[flag],
      eventName: event.name,
      company: emailCompany(event),
      cover,
      paragraphs: [
        `A new photo at "${event.name}" is hidden until you approve it. ${REASONS[flag]}`,
        "It can make mistakes, so have a look and approve or delete the photo. Other guests can’t see it until you do.",
        "More photos may be waiting by the time you look. We send this email at most once an hour.",
      ],
      button: { label: "Review photos", url: `${SHARE_ORIGIN}/host/events/${eventId}` },
    }),
  }).catch(() => false);
  if (!isSent) await releaseFlagEmail(env, eventId, now);
}
