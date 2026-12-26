import { guestRange, type UnusedGift } from "./tiers";

export const GIFT_LINES_CSS = `
.gift-line { margin: 0 0 var(--space-md); color: var(--fg); font: 400 14px/1.5 var(--font); text-wrap: pretty; overflow-wrap: anywhere; }
`;

// What the host home says about each gift the signed-in host hasn't used yet.
export function GiftLines({ gifts }: { gifts: UnusedGift[] }) {
  return gifts.map((gift) => (
    <p class="gift-line">
      {gift.fromName} gave you an event for {guestRange(gift.tier.guests)}. Create an event, then use it from the event’s upgrade card.
    </p>
  ));
}
