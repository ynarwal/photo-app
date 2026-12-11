# Product

Photo sharing for weddings, trips and any gathering. A host creates an event and shares a link or QR code. Guests open it on their phone, upload photos and see everyone else's. No app to install, no account for guests.

This file steers the factory. It wins over every other input. Only the owner changes it; CI stops the factory from editing it.

## Principles

- Guests should get from scanning the QR code to uploading in under 30 seconds.
- The event link is the permission. Anyone with it can view and upload; nobody without it can see anything. A host can optionally add a password, and then guests need both the link and the password. A host can instead make the event invite-only, and then only invited guests get in, each through their own link.
- Photos belong to the event's people. Never make them visible outside the event.
- Keep hosting under $50 a month in total.

## Version 1

Hosts sign in with an email magic link, create an event (name and date), and get a link and a printable QR code. They can delete any photo, and revoke the link to issue a new one.

Guests open the link, type their name once, upload several photos at once from their camera roll, and browse everyone's photos in a grid, newest first. Anyone in the event can open a photo full size and download it.

Uploads are resized into thumbnails so the grid loads quickly on poor wifi.

Hosts can start a slideshow for a screen at the venue. It shows the event's photos as they arrive, with the event name and its QR code in a corner so guests in the room can join.

Events expire 90 days after creation. The host gets a warning email at 60 and 80 days and can extend once. Expired events and their photos are deleted for good.

## Roadmap

Version 1 and the first two roadmaps are built: zip download, likes, comments, albums, "photos I'm in", uploads that are never lost, photos that open everywhere, live updates, host stats, invite-only events, the rehearsal script, the recap email and zip links before expiry.

Paid apps in this space charge about $20 to $120 per event, cap photos or guests on their free tiers, and delete free galleries after 7 to 30 days. The next goal is to beat them on experience while staying free: the features guests actually use, with fewer steps than anyone else.

In this order:

1. A landing page that sells it in five seconds. It says what the app does, that it's free with no cap on photos or guests and nothing for guests to install, and lets a visitor try the guest view of a sample event before signing in. Every claim on it is true.
2. A print kit. Besides the QR cards, the host can print a table tent and a large welcome sign, each with the event name, the QR code, the link typed out and one line telling guests what to do.
3. Ready-made messages. The host can copy or share a message inviting guests before the event, a day-of reminder, and a short "last call" line for the MC to read out, each with the event link.
4. A guestbook. Guests can leave the hosts a written note or a voice message of up to a minute from the event page. Everyone in the event sees them on a Guestbook tab, and the host can delete any.
5. Photo challenges. The host can add a short list of photo prompts, such as "the first dance" or "a selfie with the couple", or pick from suggestions. Guests see them on the event page, and a photo added from a prompt is filed in that prompt's album.
6. A surprise reveal. The host can choose when guests see each other's photos: right away (the default), from a time the host picks, or never, so only the host sees them. Guests always see their own photos. Until the reveal, the grid, slideshow, zip and every photo URL follow the same rule.
7. Duplicates don't pile up. When the same photo file is uploaded twice to an event, it's stored once and the guest sees it as uploaded.
8. The morning after. The morning after the event date, the host gets an email saying how many photos came in from how many guests, with a link to the event and a link to download everything.
9. A fair-use limit that real guests never meet. One guest can upload at most 500 photos an hour to an event. Past that, uploads are refused with a clear message, which keeps a script or a stuck phone from running up the bill.

## Out of scope

Video. Public or discoverable events. Native mobile apps.

Face search from a selfie: it needs a paid face-matching service, and "photos I'm in" already covers it. Film filters, date stamps and shot limits: photos stay as they were taken. Upload by email or text message: it needs an outside mail or SMS service.

For now: storing photos anywhere but our own storage, such as the host's Google Drive. Decide after the first real event.

For now: paid branded and white-label tiers for corporate events (#211). An idea to pilot at a few company events before building.
