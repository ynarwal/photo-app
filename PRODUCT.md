# Product

Photo sharing for weddings, trips and any gathering. A host creates an event and shares a link or QR code. Guests open it on their phone, upload photos and see everyone else's. No app to install, no account for guests.

This file steers the factory. It wins over every other input. Only the owner changes it; CI stops the factory from editing it.

## Principles

- Guests should get from scanning the QR code to uploading in under 30 seconds.
- The event link is the permission. Anyone with it can view and upload; nobody without it can see anything. A host can optionally add a password, and then guests need both the link and the password. A host can instead make the event invite-only, and then only invited guests get in, each through their own link.
- Photos belong to the event's people. Never make them visible outside the event.
- A guest is never turned away at the party. Limits fall on the host, never on a guest holding a phone at the reception. The one exception is an event that has not started: it takes only 10 photos until the day before its date.
- Keep hosting under $50 a month in total, not counting payment fees.

## Pricing

Small events are free. Bigger events pay once per event, by how many guests add photos, at about half what the best-known guest camera app charges. No subscriptions.

- Up to 10 guests: free.
- Up to 25 guests: $2.49, £1.99, €2.29 or A$3.99.
- Up to 50 guests: $7.49, £5.99, €6.49 or A$11.49.
- Over 50 guests: $22.99, £17.99, €19.99 or A$34.99.

Events, pack credits and gifts bought at the old 100 and 250 guest tiers count as the over 50 guests tier.

Visitors in the UK see pounds, visitors in the eurozone see euros, visitors in Australia see Australian dollars, and everyone else sees US dollars. Checkout charges the price the visitor saw, in that currency. Upgrading a paid event charges the difference between the two tiers' prices, in the currency of the new payment.

A guest counts once they add a photo or a guestbook note. Opening the link and looking never counts.

A free event has the core: uploads, the grid, likes and comments, albums, full-size downloads and the zip, and it is kept for 30 days. A paid event also gets short video clips, the slideshow, the guestbook, host controls (approval, an AI photo check, a password or invite-only, and the surprise reveal), and is kept for 90 days. With the AI photo check, the host can have new photos checked by AI. A photo that looks inappropriate is hidden until the host approves it. With photo locations, the host can save where new photos were taken, ready for a map. It is off by default, and guests are told before they upload.

When a free event goes past 10 guests, nobody is stopped. New guests still join and upload, and see their own photos. Their photos are held for the host, who is emailed and can upgrade from their phone in under a minute. Once paid, everyone sees everything. The same applies when a paid event outgrows its tier: the host pays the difference.

An event holds a limited number of photos: 2,000 if free, then 2,500, 5,000 and 50,000 for the paid tiers. The host is emailed at 80%. When it is full, new photos are turned away until the host upgrades or deletes some. Events made before pricing have no limit. A video clip counts as 10 photos, because it takes far more storage.

Events made before pricing launched keep every feature they had, free, until they expire.

Hosts who run several events can buy a pack: 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30 or 50 events of one guest size, paid once. Each event costs that tier's price less a discount, rounded down to the cent: 30% off from 3 events, 43% off from 5, 45% off from 10 and 50% off from 20. A host can hold credits of several sizes. Using a credit upgrades one event, as if the host had paid for that tier. Credits belong to the host's sign-in email and never expire. A pack with no credits used is refunded in full within 14 days.

Anyone can give someone an event as a gift, such as a parent for a couple's wedding. The gifter picks a tier, types the person's email and a short note, and pays on Stripe's hosted Checkout, with no sign-in. The person is emailed, and once signed in with that address has a credit for one event of that tier, used like a pack credit. If the event outgrows it, the host pays the difference. Gift credits never expire, and an unused one is refunded on request. Guests never see gifting.

Payments go through Stripe's hosted Checkout page, so the app never sees a card number. Stripe charges per payment, with no monthly fee.

## Version 1

Hosts sign in with an email magic link, create an event (name and date), and get a link and a printable QR code. They can delete any photo or the whole event, and revoke the link to issue a new one.

An event can run for several days, such as a wedding weekend or a trip: the host sets an end date, up to 14 days after the event date. The morning-after email then comes the morning after the last day.

An event starts the day before its date, which covers time zones and the evening before. A host who wants to start sooner changes the date to today. Until then guests see when it starts, and the event takes up to 10 photos from anyone, to try it out. Once an event holds more than 100 photos, its dates are fixed and can't be changed. Uploads stay open until the event expires.

Guests open the link, type their name once, upload several photos at once from their camera roll, and browse everyone's photos in a grid, newest first. Anyone in the event can open a photo full size and download it.

Uploads are resized into thumbnails so the grid loads quickly on poor wifi.

Hosts can start a slideshow for a screen at the venue. It shows the event's photos as they arrive, with the event name and its QR code in a corner so guests in the room can join.

A free event is kept for 30 days and a paid event for 90, counted from the event's last day, or from the day it was created if that is later or the event is dated more than two years ahead. A host can extend a paid event once, by 30 days, but not a free one, and gets warning emails 30 and 10 days before a paid event expires, or 7 and 2 days before a free one does. Events made or paid for before this rule keep the expiry date they had until their date is changed, so an event paid for back then keeps its year. Changing an event's date moves its expiry with it, earlier or later, but never to less than its usual 30 or 90 days from that day. Expired events and their photos are deleted for good.

## Roadmap

Version 1 and the first two roadmaps are built: zip download, likes, comments, albums, uploads that are never lost, photos that open everywhere, live updates, host stats, invite-only events, the rehearsal script, the recap email and zip links before expiry.

Paid apps in this space charge about $5 to $120 per event, and the best known is free only up to 10 guests. The goal is to be clearly better for guests and hosts at about half the price: the features guests actually use, with fewer steps than anyone else.

In this order:

1. Plans and limits. Each event has a plan: free, or a paid guest tier. Count guests as above, hold the photos of guests past the limit for the host, and email the host when the event reaches 8 guests and when it passes 10. Paid-only features follow the plan. Existing events keep everything.
2. Upgrade and checkout. From the host's event page, the host picks a tier and pays through the payment provider's hosted checkout. The event upgrades as soon as the provider confirms the payment. Upgrading a paid event charges only the difference.
3. A landing page that sells it in five seconds. It says what the app does, that small events are free and bigger ones pay once, shows the price list, says nothing for guests to install, and lets a visitor try the guest view of a sample event before signing in. Every claim on it is true.
4. Dropped: a band colour and logo chosen by the host. Branding is only for company sites (item 17).
5. A print kit. Besides the QR cards, the host can print a table tent and a large welcome sign, each with the event name, the QR code, the link typed out and one line telling guests what to do.
6. Ready-made messages. The host can copy or share a message inviting guests before the event, a day-of reminder, and a short "last call" line for the MC to read out, each with the event link.
7. A guestbook. Guests can leave the hosts a written note or a voice message of up to a minute from the event page. Everyone in the event sees them on a Guestbook tab, and the host can delete any.
8. Photo challenges. The host can add a short list of photo prompts, such as "the first dance" or "a selfie with the couple", or pick from suggestions. Guests see them on the event page, and a photo added from a prompt is filed in that prompt's album.
9. A surprise reveal. The host can choose when guests see each other's photos: right away (the default), from a time the host picks, or never, so only the host sees them. Guests always see their own photos. Until the reveal, the grid, slideshow, zip and every photo URL follow the same rule.
10. Duplicates don't pile up. When the same photo file is uploaded twice to an event, it's stored once and the guest sees it as uploaded.
11. The morning after. The morning after the event date, the host gets an email saying how many photos came in from how many guests, with a link to the event and a link to download everything.
12. A fair-use limit that real guests never meet. One guest can upload at most 500 photos an hour to an event. Past that, uploads are refused with a clear message, which keeps a script or a stuck phone from running up the bill.
13. Photos I'm in. When the host has turned it on, a guest or the host can take a selfie and see only the photos they're in. The matching happens on their phone, and the selfie never leaves it. Don't start until the owner says the phone trial in `docs/face-search-spec.md` has passed.
14. An AI assistant for hosts. A host can ask it to set up and run their event. It asks before it emails anyone, changes a setting or changes when guests see photos. It never approves or deletes photos, and never sees them.
15. Local currencies. Prices, the upgrade sheet, packs, gifts and Checkout are in pounds, euros or Australian dollars for visitors from those places, as listed under Pricing, and in US dollars everywhere else.
16. Languages. The guest and host pages in languages other than English. Don't start until the owner says which languages come first.
17. Company sites. A company runs events under its own name and address, such as photos.acme.com, with acme.everyone.camera working too. It has a theme: light and dark colours, fonts, corners, header style, app icon, link preview and app name. The theme may fill the header and buttons with the company's colour and use its own fonts and shapes, but must meet the same contrast, tap size and motion rules as our look. The owner sets each company up by hand. Its members are hosts who sign in on everyone.camera. When one creates an event, they choose the company or just themselves, and every current member can manage every company event. A company event is paid for like any other event. Guests reach it only on the company's address. Once it is paid, it shows in the company's theme and guests see no sign of us, except on the privacy and terms pages, which are themed and say that everyone.camera stores the photos for the company, next to an optional link to the company's own policy. Emails about the event carry the company's name and are sent from everyone.camera. Not yet: custom wording, the company's own email sender, a page where companies edit their theme, member roles, and anything built for stadium-sized events.
18. Photo notifications for hosts. A host can turn on notifications for an event on each phone or computer they use, and is told when guests add photos, even with the browser minimised. Photos are grouped into one notification, at most one every five minutes. It shows the event name and how many photos, never a photo or a guest's name. It is off until the host turns it on. On iPhone, the host adds the site to their Home Screen first. Notifications travel through the push services of Google, Apple, Mozilla and Microsoft, which are free.
19. Photo notifications for guests. A guest can turn on the same notifications from the event page, and is told when others add photos they may see: never one waiting for approval, held for an upgrade or hidden until the reveal, and never their own. After the first, at most one an hour. They stop when the guest can no longer open the event.
20. Reels: short video clips from guests. On a paid event, guests can add clips of up to 30 seconds and 100 MB from their camera roll, alongside photos. A clip shows in the grid as a still with a play mark. Tapping it opens it full screen, with the same buttons and gestures as a photo: swiping sideways goes to the next photo or video, and pulling down closes it. Each plays by itself and loops, and sound is off until the guest taps. Where the phone blocks autoplay, a play button shows. Likes, comments, albums, approval, the reveal, downloads, the zip and expiry treat it like a photo. The slideshow plays it silently. On a free event the picker offers photos only. A clip counts as 10 photos towards the event's limit and the hourly limit. The AI photo check sees only the still, and the host is told so. Before uploading, the guest's phone makes a smaller compressed copy, about 10 MB at most, in a format most phones play. The reels view and the slideshow play that copy, and the original is kept as it was taken for downloads and the zip. If a phone can't make the copy, the original is played instead, and where that won't play, a download is offered. Nothing is converted on a server, and no paid video service is used. Build basic clips first, then the reels view.

## Out of scope

Videos longer than 30 seconds, video editing (music, trimming, filters or text), and highlight reels made from an event's photos. Public or discoverable events. Native mobile apps. Subscriptions.

Face matching on a server, or across events: "photos I'm in" runs on the guest's phone, one event at a time. Film filters, date stamps and shot limits: photos stay as they were taken. Upload by email or text message: it needs an outside mail or SMS service.

For now: storing photos anywhere but our own storage, such as the host's Google Drive. Decide after the first real event.
