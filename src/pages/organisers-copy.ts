import { PACK_RANGE, PACK_REFUND_DAYS } from "../features/plans";
import { PAID_KEPT } from "./pricing-copy";

export const ORGANISERS_PAGE_TITLE = "For planners, venues and companies: everyone.camera";
export const ORGANISERS_DESCRIPTION = `Event photo sharing for planners, venues and companies. Buy ${PACK_RANGE.fewest} or more events at once and save ${PACK_RANGE.leastOff}% to ${PACK_RANGE.mostOff}%. Guests add photos with no app to install.`;

export const ORGANISERS_TITLE = "You run the event.\nYour guests take the photos.";
export const ORGANISERS_LEDE = "For planners, venues and companies. Guests scan a code and add photos from their own phones, with no app to install.";

export const BUY_PACK = {
  title: "Buy more events,\npay less for each",
  text: `Pay once and use them whenever you like. Each has every paid feature and is kept for ${PAID_KEPT}.`,
  terms: `Pay once, on Stripe. Unused events never expire. Changed your mind? Get a full refund within ${PACK_REFUND_DAYS} days if you haven’t used any.`,
};

export const COMPANY = {
  title: "Your name on it,\nnot ours",
  text: "Once an event is paid for, guests see your company’s name, colours and fonts, at your own web address. Emails about it carry your name too, and everyone on your team can manage it.",
  legend: "Try a look",
  link: "Ask us to set it up",
  subject: "Events under our company’s name",
  terms: "We set it up by hand, and each event is paid for like any other. A pack bought without this keeps the everyone.camera name and look.",
};

export const DAYS_TITLE = "From the first sign\nto the last photo";
export const DAYS = [
  { when: "Before", what: "Print a welcome sign, table tents and cards with the event’s code. Send guests one link." },
  { when: "During", what: "On a paid event, put the photos on a big screen. Approve each one first, or have AI check them." },
  { when: "After", what: "Take every photo in full size, in one zip you can hand to your client." },
];
