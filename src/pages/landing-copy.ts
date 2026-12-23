import { formatCount } from "../core/html";
import type { SampleKind } from "../features/demo";
import { FREE_LIMIT, PACK, paidPhotoLimits, PHOTO_LIMITS, priceList, type Currency } from "../features/plans";

export const LARGEST_EVENT = Math.max(...priceList("usd").map((tier) => tier.guests));

export const HERO_TITLE = "Everyone’s photos,\nall in one place.";

export const HERO_LEAD = "Make a page for your wedding, party or trip, and guests add photos from their phones by scanning a code, with no app to install.";

export const HERO_PRICE = [`Free for up to ${FREE_LIMIT} guests.`, "Pay once for more.", "Guests never pay."];

export type LedeName = "how" | "screen-show" | "print" | "access" | "photo-check" | "guestbook" | "originals" | "reveal";

type KindPage = {
  link: string;
  title: string;
  description: string;
  lead: string;
  ledes: Record<LedeName, string>;
  questions: [[string, string], [string, string]];
};

export const KIND_PAGES: Record<SampleKind, KindPage> = {
  wedding: {
    link: "Weddings",
    title: "Wedding photo sharing with a QR code: everyone.camera",
    description: "One link for every guest’s wedding photos. Guests scan a QR code and add photos from their phone, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Guests scan the QR code on the table and add their photos. Nothing to install, and small events are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Photos appear on any TV or projector as guests add them.",
      print: "Table tents, QR cards and a welcome sign.",
      access: "Try each way in.",
      "photo-check": "Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "A guestbook with notes and voice messages up to a minute.",
      originals: "Every download is the file they added, or a full-size JPEG for iPhone photos.",
      reveal: "Until then, they see only their own.",
    },
    questions: [
      ["Can grandparents use it?", "Yes: they point their phone’s camera at the code on the table and type their name. There’s nothing to download or remember."],
      ["Does it work for trips or birthdays?", "Yes, anything with a group of people and a lot of phones. Turn on Just me to share only your own photos: only you can add them, and everyone with the link can view, download, like and comment."],
    ],
  },
  birthday: {
    link: "Birthdays",
    title: "Birthday party photo sharing with a QR code: everyone.camera",
    description: "One link for everyone’s birthday party photos. Friends scan a QR code and add photos from their phone, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Friends scan a QR code and add their party photos. Nothing to install, and small parties are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Put the party on the TV. Photos appear as friends add them.",
      print: "A QR card by the cake, a welcome sign at the door.",
      access: "Only friends with the link get in.",
      "photo-check": "Parties get wild. Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Wishes in writing, or a voice message up to a minute.",
      originals: "Every download is full size, ready to print.",
      reveal: "Show them all when the cake comes out.",
    },
    questions: [
      ["Can friends who can’t come add photos?", "Yes: anyone with the link can add photos from wherever they are, even old ones. Each person who adds a photo counts as one guest."],
      ["Can I give it as a present?", "Yes: pick how many guests, type their email and a short note, and pay, with no sign-in. The gift never expires."],
    ],
  },
  race: {
    link: "Races",
    title: "Race day photo sharing with a QR code: everyone.camera",
    description: "One link for everyone’s race day photos. Runners and supporters scan a QR code and add photos, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Runners and supporters scan a QR code and add their photos. Nothing to install, and small events are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Put a screen at the finish. Course photos appear as they arrive.",
      print: "QR cards in race packs, a welcome sign at the finish.",
      access: "Open to every runner with the link.",
      "photo-check": "Crowds everywhere. Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Cheers from the sidelines, and voice messages up to a minute.",
      originals: "Every download is full size, finish line and all.",
      reveal: "Show them once the last runner finishes.",
    },
    questions: [
      ["Can supporters along the course add photos?", "Yes: anyone with the link adds photos from wherever they stand, and they all land in one grid."],
      ["Can I split course and finish photos?", "Yes: sort photos into albums like “The course” and “The finish”. A photo added from a challenge lands in that challenge’s album."],
    ],
  },
  conference: {
    link: "Conferences",
    title: "Conference photo sharing with a QR code: everyone.camera",
    description: "One link for every attendee’s conference photos. Attendees scan a QR code and add photos, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Attendees scan the QR code on their table and add their photos. No app, no account, and small events are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Put photos on the screen between talks, as attendees add them.",
      print: "Table tents for every table, a welcome sign at registration.",
      access: "Keep it to attendees.",
      "photo-check": "Everyone sees the screen. Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Notes from the room, and voice messages up to a minute.",
      originals: "Stage photos download full size, ready for the write-up.",
      reveal: "Show them all after the closing talk.",
    },
    questions: [
      ["Can our logo go on it?", "Yes, on a paid event: your logo and colour show on the event page, the slideshow and the print kit."],
      ["Will it cope with a few hundred people?", `Yes: one paid event takes up to ${LARGEST_EVENT} people who add photos, and people who only look never count.`],
    ],
  },
  trip: {
    link: "Trips",
    title: "Group trip photo sharing in one link: everyone.camera",
    description: "One link for the whole group’s trip photos, full size. Everyone adds photos from their own phone, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Everyone on the trip adds their photos to one link, full size. Nothing to install, and small groups are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Back home, put the whole trip on the TV.",
      print: "Most trips share the link. A QR card suits a shared house.",
      access: "Only people with the link get in.",
      "photo-check": "Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Notes and voice messages up to a minute, for what the photos missed.",
      originals: "Every download is full size, not a shrunk copy.",
      reveal: "Show them once you’re all home.",
    },
    questions: [
      ["Our trip lasts a week. Is that one event?", "Yes: one link holds the whole trip, and everyone keeps adding photos day after day."],
      ["Does each of us have to pay?", `No. Only the host pays, once, and only for more than ${FREE_LIMIT} people adding photos.`],
    ],
  },
  work: {
    link: "Work events",
    title: "Work event photo sharing with a QR code: everyone.camera",
    description: "One link for everyone’s photos from the office party. Colleagues scan a QR code and add photos, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Colleagues scan a QR code and add their photos. Nothing to install, and small events are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Put the party on the office screens as colleagues add photos.",
      print: "Table tents by the food and a welcome sign at the door.",
      access: "Keep it inside the team. Try each way in.",
      "photo-check": "It’s a work party. Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Thank-yous in their own words, and voice messages up to a minute.",
      originals: "The team photo downloads full size, ready for the newsletter.",
      reveal: "Show them all on Monday morning.",
    },
    questions: [
      ["Does IT need to approve an app?", "No. It opens in the phone’s browser, with no app and no account."],
      ["Can I buy for several events?", `Yes: an event pack gives you ${PACK.events} events of up to ${PACK.tier.guests} guests each, paid once. Its credits never expire.`],
    ],
  },
  street: {
    link: "Street parties",
    title: "Street party photo sharing with a QR code: everyone.camera",
    description: "One link for the whole street’s party photos. Neighbours scan a QR code and add photos, with no app to install. Free for small events, pay once for bigger ones.",
    lead: "Neighbours scan the QR code on the welcome sign and add their photos. Nothing to install, and small events are free.",
    ledes: {
      how: "They don’t make an account, either.",
      "screen-show": "Point a projector at a garage door. Photos appear as they arrive.",
      print: "A welcome sign on the lamppost, QR cards on tables.",
      access: "Only neighbours with the link get in.",
      "photo-check": "Turn on AI to hold photos that look inappropriate. It can make mistakes: this one’s a statue.",
      guestbook: "Neighbours’ stories, in notes and voice messages up to a minute.",
      originals: "Every download is full size, so neighbours can print their own.",
      reveal: "Show them once the tables are packed away.",
    },
    questions: [
      ["Do neighbours have to swap numbers?", "No. Everyone uses the same link, so nobody shares a phone number or joins a group chat."],
      ["What if more neighbours come?", "Nobody is turned away. New neighbours still join and add photos, which wait for you until you upgrade."],
    ],
  },
};

export const PRICING_TITLE = "Small events are free.\nBigger ones pay once.";

export const PRICING_TEXT = "Pay by how many guests add photos. No subscription.";

export const PRICING_PAGE_TEXT = `${PRICING_TEXT} Guests never pay.`;

export const PRICING_PACK_TITLE = "Running several events?";

export const PRICING_PACK_LINK = "See event packs";

export const PRICING_GIFT_TITLE = "Paying for someone else’s event?";

export const PRICING_GIFT_LINK = "Give an event";

export const PRICING_PAGE_GIFT_TEXT = "Pick how many guests, type their email and a short note, and pay, with no sign-in. They get it by email, and it never expires.";

export const PRICING_MORE = "What’s included";

// What each plan includes, as `/pricing` compares them.
export const PRICING_COMPARISON: { feature: string; free: string; paid: string }[] = [
  { feature: "Guests who add photos, up to", free: "10", paid: "500" },
  { feature: "Photos kept", free: "90 days", paid: "A year" },
  { feature: "Uploads, likes, comments, albums and photo challenges", free: "Yes", paid: "Yes" },
  { feature: "Full-size downloads", free: "Yes", paid: "Yes" },
  { feature: "Short video clips, up to 30 seconds", free: "No", paid: "Yes" },
  { feature: "Slideshow for a big screen", free: "No", paid: "Yes" },
  { feature: "Guestbook with voice messages", free: "No", paid: "Yes" },
  { feature: "Your colour and logo", free: "No", paid: "Yes" },
  { feature: "Password or invite-only", free: "No", paid: "Yes" },
  { feature: "Approve photos first, or have AI check them", free: "No", paid: "Yes" },
  { feature: "Surprise reveal", free: "No", paid: "Yes" },
];

export const PRICING_KEPT = "Planning ahead? An event dated up to two years ahead is kept until at least 30 days after its date, on either plan.";

export const PRICING_OVER = "Go past your plan’s limit and nobody is stopped. New guests still get in, and their photos wait for you until you upgrade.";

export const PRICING_NOTE = "A guest counts once they add a photo or a guestbook note. Just looking never counts.";

export const PRICING_ALL_LINK = "See packs, gifts and what’s included";

export const PRICING_PAGE_TITLE = "Pricing: everyone.camera";

export function pricingDescription(currency: Currency): string {
  const [freeTier, cheapestTier] = priceList(currency);
  return `Events of up to ${freeTier?.guests} guests are free. Bigger ones pay once, from ${cheapestTier?.label}, by how many guests add photos. No subscription, and guests never pay or install anything.`;
}

export const PRICING_QUESTIONS = ["Is it really free?", "How long are photos kept?", "Is there a limit on uploads?"];

export const STEP_TEXTS = [
  "You create an event and get a link and QR code.",
  "Guests point their phone’s camera at the code, type their name and add photos.",
  "Everyone can see and download every photo, unless you hold some back.",
];

export const HOW = {
  title: "Guests don’t\ninstall anything",
};

export const SLIDESHOW = {
  title: "Put it on\nthe big screen",
  paid: true,
};

export const PRINT = {
  title: "Print it.\nPut it on the tables.",
};

export const ACCESS = {
  title: "You decide\nwho gets in",
};

export const PHOTO_CHECK = {
  title: "You see it before\nthe room does",
  paid: true,
};

export const GUESTBOOK = {
  title: "Hear them say it,\nnot just write it",
  paid: true,
};

export const ORIGINALS = {
  title: "Photos stay as\nthey were taken",
};

export const REVEAL = {
  title: "Keep it a surprise\nuntil you’re ready",
  paid: true,
  text: "Pick when guests see each other’s photos.",
};

export const FAQ_TITLE = "Answers before\nyou ask";

export function questions(currency: Currency): string[][] {
  const [freeTier, cheapestTier] = priceList(currency);
  const freeGuests = freeTier?.guests;
  const { fewest, most } = paidPhotoLimits();
  return [
    ["Is it really free?", `For up to ${freeGuests} guests, yes, and a bigger event pays once, from ${cheapestTier?.label}, with no subscription. If a free event passes ${freeGuests} guests, no guest is stopped: new guests still join and add photos, which wait for you until you upgrade.`],
    ["Do guests need an app?", "No app and no account: they open the link in their phone’s browser and type their name once. Try it in the sample event, where nothing you do is saved."],
    ["Isn’t a group chat enough?", "Group chats usually shrink photos when they send them; here, every download is full size. Guests don’t join a group or share their phone number, and every photo is in one grid."],
    ["Who can see the photos?", "Only people with the event’s link, and on a paid event you can add a password, or make it invite-only so each guest gets their own link by email. Nothing is sent to analytics or ad services."],
    ["Can I approve photos first?", "Yes, on a paid event: turn on approval and nothing appears until you’ve seen it. You can also choose when guests see each other’s photos: right away, from a time you pick, or never."],
    ["Do I get the original files?", "Yes: downloads are the file the guest added, and iPhone HEIC photos are saved as full-size JPEGs so they open everywhere. Take every photo in one zip, or just the ones you like."],
    ["Can guests find photos they’re in?", "Yes, when the host turns it on. Each guest takes a selfie, and their own phone finds the photos they’re in."],
    ["Can I set it up before the day?", "Yes, up to two years ahead: an event is always kept until at least 30 days after its date, and you can extend it once by another 90 days. Copy a ready-made invite, a day-of reminder and a last call for the MC, and add challenges like “the first dance”, whose photos land in their own album."],
    ["How long are photos kept?", "A free event and its photos are deleted after 90 days, and a paid event after a year. The host gets a warning email first, with a link to download every photo as a zip, and can extend once."],
    ["What if the venue’s wifi is bad?", "Photos wait on the guest’s phone and try again when the signal comes back, so nothing is lost. Guests can keep taking photos meanwhile."],
    ["Do I still need a photographer?", "This doesn’t replace one. It gathers the photos guests take from their seats, the moments a photographer can’t be at."],
    ["Does it take videos?", "Yes, on a paid event: guests can add clips of up to 30 seconds from their camera roll, next to their photos. A free event takes photos only."],
    ["Is there a limit on uploads?", `Each photo can be up to 25 MB, and each video up to 100 MB and 30 seconds. An event holds up to ${formatCount(PHOTO_LIMITS.free)} photos if it’s free or ${formatCount(fewest)} to ${formatCount(most)} if it’s paid, depending on its plan, and one guest can add up to 500 photos an hour, with a video counting as 10.`],
    ["Can guests delete their photos?", "Yes. Guests can delete their own photos, and the host can delete any photo."],
  ];
}

export const CLOSING_TITLE = "Every photo from\nthe day, in one place.";
