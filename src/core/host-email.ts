import { sendEmail, type EmailKind, type EmailMessage } from "./email";
import { findHostRecipients } from "./host-email/queries";

// Emails the people who run an event now. True when there is nobody left to email, so callers don't try again.
export async function sendHostEmail(env: Env, kind: EmailKind, eventId: number, message: Omit<EmailMessage, "to">): Promise<boolean> {
  const [first, ...others] = await findHostRecipients(env, eventId);
  if (first === undefined) return true;
  return sendEmail(env, kind, { ...message, to: others.length === 0 ? first : [first, ...others] });
}
