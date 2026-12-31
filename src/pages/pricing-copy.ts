import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { capitalised } from "../core/html";
import { FREE_LIMIT, guestRange, MOST_PHOTOS, namedPhotos, PACK_RANGE, priceList, type Currency } from "../features/plans";
import { TRY_OUT_PHOTOS } from "../core/event-start";
import { PRICING_TEXT, REFUND_QUESTION, UPLOADS_QUESTION } from "./landing-copy";

export const PRICING_PAGE_TEXT = `${PRICING_TEXT} Guests never pay.`;

export const PRICING_QUESTION = "How many guests will add photos, at most?";

export const PRICING_START = ["Every event starts free.", "You pay when you need to."];

export type PriceSize = { guests: number; label: string; isFree: boolean; facts: [string, string] };

export function priceSizes(currency: Currency): PriceSize[] {
  return priceList(currency).map(({ guests, label, photos }) => {
    const isFree = guests === FREE_LIMIT;
    const keptDays = isFree ? FREE_KEPT_DAYS : PAID_KEPT_DAYS;
    const named = namedPhotos(photos);
    const room = named ? `Room for ${named}` : MOST_PHOTOS;
    return { guests, label, isFree, facts: [`${capitalised(guestRange(guests))} add photos, and just looking is free.`, `${room}, kept for ${keptDays} days.`] };
  });
}

export const PRICING_INCLUDES_TITLE = "Every paid size\ngets everything";

export const PRICING_EVERY_EVENT = {
  title: "Every event, free or paid",
  features: ["Uploads, likes and comments", "Albums and photo challenges", "Every photo in full size, or all of them in one zip", `Kept for at least ${FREE_KEPT_DAYS} days`],
};

export const PRICING_PAID_EVENTS = {
  title: "Paid events also get",
  features: [
    { name: "Slideshow", text: "Put new photos on a big screen as they arrive." },
    { name: "Guestbook", text: "Guests leave a note or a voice message." },
    { name: "You see it first", text: "Approve photos yourself, or have AI check them." },
    { name: "Private", text: "Add a password, or let in only the people you invite." },
    { name: "Surprise reveal", text: "Pick when guests see each other’s photos." },
    { name: `Kept for ${PAID_KEPT_DAYS} days`, text: "Three times as long as a free event." },
  ],
};

export const PRICING_PHOTO_LOCATIONS = { name: "Photo locations", text: "Save where new photos were taken, to see them on a map. Off unless you turn it on." };

// Photo locations are listed only while the site flag is on, just before how long the event is kept.
export function paidEventFeatures(hasPhotoLocations: boolean): { name: string; text: string }[] {
  const features = PRICING_PAID_EVENTS.features;
  if (!hasPhotoLocations) return features;
  return [...features.slice(0, -1), PRICING_PHOTO_LOCATIONS, ...features.slice(-1)];
}

export const PRICING_NOTES = [
  { question: "More guests than you planned?", answer: "Nobody is stopped. New guests still get in, and their photos wait for you until you upgrade." },
  { question: "Who counts as a guest?", answer: "Someone who adds a photo or a guestbook note. Just looking never counts." },
  { question: "Planning ahead?", answer: `Make the event up to two years ahead. The days it’s kept only start after its last day, on either plan. Until the day before its date, it takes only ${TRY_OUT_PHOTOS} photos in all, to try it out (change the date to today to start sooner).` },
];

export const PRICING_PACK = {
  title: "Running several events?",
  discount: `${PACK_RANGE.leastOff}% to ${PACK_RANGE.mostOff}% off`,
  from: `from ${PACK_RANGE.fewest} events`,
  text: "Pick any size and how many events. The more you buy, the less each one costs. Pay once, and they never expire.",
  link: "See event packs",
};

export const PRICING_GIFT_TITLE = "Paying for someone else’s event?";

export const PRICING_PAGE_GIFT_TEXT = "Pick how many guests, type their email and a short note, and pay, with no sign-in. They get it by email, and it never expires.";

export const PRICING_PAGE_TITLE = "Pricing: everyone.camera";

export function pricingDescription(currency: Currency): string {
  const [freeTier, cheapestTier] = priceList(currency);
  return `Events of up to ${freeTier?.guests} guests are free. Bigger ones pay once, from ${cheapestTier?.label}, by how many guests add photos. No subscription, and guests never pay or install anything.`;
}

export const PRICING_QUESTIONS = ["Is it really free?", REFUND_QUESTION, "How long are photos kept?", UPLOADS_QUESTION];
