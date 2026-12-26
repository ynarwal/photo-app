import { checkoutCurrency, readForm, toCheckout, unknownCurrency } from "./checkout-form";
import { giftFormValues, parseGift, type GiftField, type GiftValues } from "./gift";
import { openCheckout } from "./stripe";
import { guestRange, soldTier, type Currency } from "./tiers";

const GIFT_PATH = "/gift";

export type GiftCheckout = { kind: "answered"; response: Response } | { kind: "refused"; values: GiftValues; field: GiftField; error: string; currency: Currency };

// Anyone can give an event, so there's no session: the gifter types their own email on Stripe.
export async function openGiftCheckout(request: Request, env: Env): Promise<GiftCheckout> {
  const form = await readForm(request);
  const currency = checkoutCurrency(form, request);
  if (!currency) return { kind: "answered", response: unknownCurrency() };
  const values = giftFormValues(form);
  const gift = parseGift(values, soldTier(values.tier));
  if (gift.kind === "refused") return { ...gift, currency };
  const { tier, recipientEmail, fromName, note } = gift.order;
  const giftUrl = `${new URL(request.url).origin}${GIFT_PATH}`;
  const metadata: Record<string, string> = { kind: "gift", plan: tier.plan, recipient_email: recipientEmail, from_name: fromName };
  if (note) metadata.note = note;
  const checkoutUrl = await openCheckout(env, {
    email: null,
    cents: tier.prices[currency],
    currency,
    name: `Gift: a photo event for ${guestRange(tier.guests)}`,
    successUrl: `${giftUrl}?sent=1`,
    cancelUrl: giftUrl,
    metadata,
  });
  return { kind: "answered", response: toCheckout(checkoutUrl, { path: GIFT_PATH, label: "Back to the gift" }) };
}
