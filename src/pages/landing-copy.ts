import { priceList, type Currency } from "../features/plans";

export const HERO_TITLE = "Everyone’s photos.\nOne link.";

export const HERO_LEAD = "Guests scan a QR code and add their photos: nothing to install, free for small events, pay once for bigger ones.";

export const PRICING_TITLE = "Small events are free.\nBigger ones pay once.";

export const PRICING_TEXT = "Pay by how many guests add photos. No subscription. Guests never pay.";

export const PRICING_PACK_TITLE = "Running several events?";

export const PRICING_PACK_LINK = "See event packs";

export const PRICING_GIFT_TITLE = "Paying for someone else’s event?";

export const PRICING_GIFT_TEXT = "They get it by email.";

export const PRICING_GIFT_LINK = "Give an event";

export const PRICING_MORE = "What’s included";

export const PRICING_FEATURES = "Every event gets uploads, the grid, likes, comments, albums, photo challenges and full-size downloads. A free event is kept for 90 days. A paid event also gets the slideshow, the guestbook, your colour and logo, and host controls (approval, an AI check for inappropriate photos, a password or invite-only, and the surprise reveal), and is kept for a year.";

export const PRICING_OVER = "Go past your plan’s limit and nobody is stopped. New guests still get in, and their photos wait for you until you move up.";

export const PRICING_NOTE = "A guest counts once they add a photo or a guestbook note. Just looking never counts.";

export const STEP_TEXTS = [
  "Guests scan the QR code and type their name once.",
  "They pick photos from their camera roll.",
  "Everyone can see and download every photo.",
];

export const HOW = {
  title: "Guests don’t\ninstall anything",
  text: "No account, no password.",
};

export const SLIDESHOW = {
  title: "Put it on\nthe big screen",
  paid: true,
  text: "Photos appear on any TV or projector as guests add them.",
};

export const PRINT = {
  title: "Print it.\nPut it on the tables.",
  text: "The print kit: table tents, QR cards, a welcome sign.",
};

export const ACCESS = {
  title: "You decide\nwho gets in",
  lede: "Try each way in.",
};

export const PHOTO_CHECK = {
  title: "You see it before\nthe room does",
  paid: true,
  text: "Turn it on, and AI holds photos that look inappropriate until you decide. It can make mistakes: this one’s a statue.",
};

export const GUESTBOOK = {
  title: "Hear them say it,\nnot just write it",
  paid: true,
  text: "A guestbook with notes and voice messages up to a minute.",
};

export const ORIGINALS = {
  title: "Photos stay as\nthey were taken",
  text: "No shot limits or filters. Every download is the file they added, or a full-size JPEG for iPhone photos.",
};

export const REVEAL = {
  title: "Keep it a surprise\nuntil you’re ready",
  paid: true,
  text: "Pick when guests see each other’s photos. Until then, only their own.",
};

export const FAQ_TITLE = "Answers before\nyou ask";

export function questions(currency: Currency): string[][] {
  const [freeTier, cheapestTier] = priceList(currency);
  const freeGuests = freeTier?.guests;
  return [
    ["Is it really free?", `For up to ${freeGuests} guests, yes, and a bigger event pays once, from ${cheapestTier?.label}, with no subscription. If a free event passes ${freeGuests} guests, no guest is stopped: new guests still join and add photos, which wait for you until you upgrade.`],
    ["Do guests need an app?", "No app and no account: they open the link in their phone’s browser and type their name once. Try it in the sample event, where nothing you do is saved."],
    ["Isn’t a group chat enough?", "Group chats usually shrink photos when they send them; here, a download is the file the guest added. Guests don’t join a group or share their phone number, and every photo is in one grid."],
    ["Who can see the photos?", "Only people with the event’s link, and on a paid event you can add a password, or make it invite-only so each guest gets their own link by email. Nothing is sent to analytics or ad services."],
    ["Can I approve photos first?", "Yes, on a paid event: turn on approval and nothing appears until you’ve seen it. You can also choose when guests see each other’s photos: right away, from a time you pick, or never."],
    ["Do I get the original files?", "Yes: downloads are the file the guest added, and iPhone HEIC photos are saved as full-size JPEGs so they open everywhere. Take every photo in one zip, or just the ones you like."],
    ["Can guests find photos they’re in?", "Yes, when the host turns it on. Each guest takes a selfie, and their own phone finds the photos they’re in."],
    ["Can I set it up before the day?", "Yes: a free event is kept for 90 days from when you make it and a paid event for a year, and you can extend either once by another 90 days. Copy a ready-made invite, a day-of reminder and a last call for the MC, and add challenges like “the first dance”, whose photos land in their own album."],
    ["How long are photos kept?", "A free event and its photos are deleted after 90 days, and a paid event after a year. The host gets a warning email first, with a link to download every photo as a zip, and can extend once."],
    ["What if the wifi is bad at the venue?", "Photos wait on the guest’s phone and try again when the signal comes back, so nothing is lost. Guests can keep taking photos meanwhile."],
    ["Does it work for trips or birthdays?", "Yes, anything with a group of people and a lot of phones. Turn on Just me to share only your own photos: only you can add them, and everyone with the link can view, download, like and comment."],
    ["Do I still need a photographer?", "This doesn’t replace one. It gathers the photos guests take from their seats, the moments a photographer can’t be at."],
    ["Does it take videos?", "No, photos only."],
    ["Is there a limit on uploads?", "Each photo can be up to 25 MB. One guest can add up to 500 photos an hour to an event, which real guests never reach: it only stops a script or a stuck phone."],
    ["Can a guest take a photo back?", "Yes. Guests can delete their own photos, and the host can delete any photo."],
  ];
}

export const CLOSING_TITLE = "Every photo from\nthe day, in one place.";
