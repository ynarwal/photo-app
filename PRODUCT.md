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

Version 1 and the first roadmap (zip download, likes, comments, albums, "photos I'm in") are built. The next goal is an app that survives a real wedding with 150 guests on bad wifi, and then one that guests want to use for their own events.

In this order:

1. Uploads are never lost silently. If a photo fails because the signal drops, the phone locks or the tab is closed, the guest sees which photos didn't make it and can retry them with one tap. Photos picked but not yet sent are still there after the page reloads.
2. Every photo opens everywhere. A photo uploaded from any phone opens full size and downloads on any other phone or computer, including iPhone HEIC photos viewed on Android or Windows.
3. The event page updates by itself. While a guest has the event page open on screen, new photos from others show up within about 20 seconds as a "new photos" button at the top, which adds them to the grid when tapped. The page doesn't check for new photos while it's hidden.
4. Hosts can see whether guests got in quickly. The event's stats card shows the typical time from opening the link to the first upload, and how many uploads failed. Nothing is sent to an outside analytics service.
5. Invite-only events. A host can choose to invite guests by email instead of sharing one link. Each guest gets their own link by email, and opening it is the only sign-in. The host can remove a guest, which turns off that guest's link. Scanning the event's QR code asks for an email and sends a link only to invited guests.
6. A rehearsal script for a big event. The owner can run it against a test event on the live site: it acts as 150 guests uploading 20 photos each within an hour, then reports failed and slow requests.
7. A recap after the event. A few days after the event date, guests who signed up for email get the host's starred highlights, a link back to the event and a link to make their own event.
8. Nothing is lost when an event expires. The 60 and 80 day warning emails include a link to download every photo as a zip, and the host can email that link to themselves at any time.

## Out of scope

Video. Public or discoverable events. Native mobile apps.

For now: storing photos anywhere but our own storage, such as the host's Google Drive. Decide after the first real event.

For now: paid branded and white-label tiers for corporate events (#211). An idea to pilot at a few company events before building.
