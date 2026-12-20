import { emailBody, EMAIL_PATTERN, sendEmail, type EmailContent } from "../../core/email";
import { APP_NAME, SHARE_ORIGIN } from "../../core/html";
import { paidTier, type Tier } from "./tiers";

export const GIFT_EMAIL_MAX = 254;
export const GIFT_NAME_MAX = 60;
export const GIFT_NOTE_MAX = 280;

export type GiftOrder = { tier: Tier; recipientEmail: string; fromName: string; note: string };
export type GiftValues = { tier: string; email: string; fromName: string; note: string };
export type GiftField = keyof GiftValues;
export type GiftForm = { kind: "order"; order: GiftOrder } | { kind: "refused"; field: GiftField; error: string; values: GiftValues };

// The same rules read the gifter's form and, after payment, the Checkout metadata the form produced.
export function parseGift(values: GiftValues): GiftForm {
  const refuse = (field: GiftField, error: string): GiftForm => ({ kind: "refused", field, error, values });
  const tier = paidTier(values.tier);
  if (!tier) return refuse("tier", "Please pick how many guests the event is for.");
  const recipientEmail = values.email.trim().toLowerCase();
  const isEmail = EMAIL_PATTERN.test(recipientEmail) && recipientEmail.length <= GIFT_EMAIL_MAX;
  if (!isEmail) return refuse("email", "Please enter their full email address, like name@example.com.");
  const fromName = values.fromName.replace(/\s+/g, " ").trim();
  if (!fromName) return refuse("fromName", "Please enter your name, so they know who it’s from.");
  if (fromName.length > GIFT_NAME_MAX) return refuse("fromName", `Your name must be ${GIFT_NAME_MAX} characters or fewer.`);
  const note = values.note.replace(/\r\n?/g, "\n").trim();
  if (note.length > GIFT_NOTE_MAX) return refuse("note", `The note must be ${GIFT_NOTE_MAX} characters or fewer.`);
  return { kind: "order", order: { tier, recipientEmail, fromName, note } };
}

export function giftFormValues(form: FormData | null): GiftValues {
  const field = (name: string) => {
    const value = form?.get(name);
    return typeof value === "string" ? value : "";
  };
  return { tier: field("tier"), email: field("email"), fromName: field("from_name"), note: field("note") };
}

export function giftEmail({ tier, recipientEmail, fromName, note }: GiftOrder): { to: string; subject: string; content: EmailContent } {
  const paragraphs = [
    `${fromName} gave you a photo event on ${APP_NAME}, for up to ${tier.guests} guests. Your guests open one link or QR code and add their photos to the same place, with no app to install.`,
    ...(note ? [`${fromName} wrote: “${note}”`] : []),
    "To use it, sign in with this email address and create your event. Then choose Upgrade on the event’s page and use your gifted event. It never expires.",
  ];
  return {
    to: recipientEmail,
    subject: `${fromName} gave you a photo event`,
    content: {
      preheader: `An event for up to ${tier.guests} guests, from ${fromName}.`,
      paragraphs,
      button: { label: "Sign in", url: `${SHARE_ORIGIN}/login` },
    },
  };
}

// The credit is already added, so a failed send is logged by sendEmail and the recipient still finds the gift on /host.
export async function emailGiftRecipient(env: Env, order: GiftOrder): Promise<void> {
  const { to, subject, content } = giftEmail(order);
  await sendEmail(env, "gift", { to, subject, ...emailBody(content) }).catch(() => false);
}
