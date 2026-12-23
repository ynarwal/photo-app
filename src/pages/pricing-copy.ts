import { DAY_MS, EVENT_LIFETIME_MS, PAID_EVENT_LIFETIME_MS } from "../core/event";
import { photoCount } from "../core/html";
import { FREE_LIMIT, PACK, packPrice, price, priceList, type Currency } from "../features/plans";
import { PRICING_TEXT } from "./landing-copy";

export const PRICING_PAGE_TEXT = `${PRICING_TEXT} Guests never pay.`;

export const PRICING_QUESTION = "How many guests will add photos, at most?";

export const PRICING_START = ["Every event starts free.", "You pay when you need to."];

const FREE_DAYS = EVENT_LIFETIME_MS / DAY_MS;
const PAID_DAYS = PAID_EVENT_LIFETIME_MS / DAY_MS;
const PAID_KEPT = PAID_DAYS === 365 ? "a year" : `${PAID_DAYS} days`;

export type PriceSize = { guests: number; label: string; isFree: boolean; facts: [string, string] };

export function priceSizes(currency: Currency): PriceSize[] {
  return priceList(currency).map(({ guests, label, photos }) => {
    const isFree = guests === FREE_LIMIT;
    const kept = isFree ? `${FREE_DAYS} days` : PAID_KEPT;
    return { guests, label, isFree, facts: [`Up to ${guests} guests add photos, and just looking is free.`, `Room for ${photoCount(photos)}, kept for ${kept}.`] };
  });
}

export const PRICING_INCLUDES_TITLE = "Every paid size\ngets everything";

export const PRICING_EVERY_EVENT = {
  title: "Every event, free or paid",
  features: ["Uploads, likes and comments", "Albums and photo challenges", "Every photo in full size, or all of them in one zip", `Kept for at least ${FREE_DAYS} days`],
};

export const PRICING_PAID_EVENTS = {
  title: "Paid events also get",
  features: [
    { name: "Slideshow", text: "Put new photos on a big screen as they arrive." },
    { name: "Short videos", text: "Guests add clips of up to 30 seconds." },
    { name: "Guestbook", text: "Guests leave a note or a voice message." },
    { name: "You see it first", text: "Approve photos yourself, or have AI check them." },
    { name: "Private", text: "Add a password, or let in only the people you invite." },
    { name: "Surprise reveal", text: "Pick when guests see each other’s photos." },
    { name: `Kept for ${PAID_KEPT}`, text: `${Math.floor(PAID_DAYS / FREE_DAYS)} times as long as a free event.` },
  ],
};

export const PRICING_NOTES = [
  { question: "More guests than you planned?", answer: "Nobody is stopped. New guests still get in, and their photos wait for you until you upgrade." },
  { question: "Who counts as a guest?", answer: "Someone who adds a photo or a guestbook note. Just looking never counts." },
  { question: "Planning ahead?", answer: "An event dated up to two years ahead is kept until at least 30 days after its date, on either plan." },
];

export function pricingPack(currency: Currency): { title: string; price: string; forWhat: string; text: string; link: string } {
  return {
    title: "Running several events?",
    price: packPrice(currency),
    forWhat: `for ${PACK.events} events`,
    text: `Each one is for up to ${PACK.tier.guests} guests. Paid once, and you save ${price(PACK.saved[currency], currency)}.`,
    link: "See event packs",
  };
}

export const PRICING_GIFT_TITLE = "Paying for someone else’s event?";

export const PRICING_PAGE_GIFT_TEXT = "Pick how many guests, type their email and a short note, and pay, with no sign-in. They get it by email, and it never expires.";

export const PRICING_PAGE_TITLE = "Pricing: everyone.camera";

export function pricingDescription(currency: Currency): string {
  const [freeTier, cheapestTier] = priceList(currency);
  return `Events of up to ${freeTier?.guests} guests are free. Bigger ones pay once, from ${cheapestTier?.label}, by how many guests add photos. No subscription, and guests never pay or install anything.`;
}

export const PRICING_QUESTIONS = ["Is it really free?", "How long are photos kept?", "Is there a limit on uploads?"];
