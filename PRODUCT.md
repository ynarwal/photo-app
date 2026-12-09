# Product

Photo sharing for weddings, trips and any gathering. A host creates an event and shares a link or QR code. Guests open it on their phone, upload photos and see everyone else's. No app to install, no account for guests.

This file steers the factory. It wins over every other input. Only the owner changes it: agents propose changes as pull requests, which the owner merges or closes.

## Principles

- Guests should get from scanning the QR code to uploading in under 30 seconds.
- The event link is the permission. Anyone with it can view and upload; nobody without it can see anything. A host can optionally add a password, and then guests need both the link and the password.
- Photos belong to the event's people. Never make them visible outside the event.
- Keep hosting under $50 a month in total.

## Version 1

Hosts sign in with an email magic link, create an event (name and date), and get a link and a printable QR code. They can delete any photo, and revoke the link to issue a new one.

Guests open the link, type their name once, upload several photos at once from their camera roll, and browse everyone's photos in a grid, newest first. Anyone in the event can open a photo full size and download it.

Uploads are resized into thumbnails so the grid loads quickly on poor wifi.

Events expire 90 days after creation. The host gets a warning email at 60 and 80 days and can extend once. Expired events and their photos are deleted for good.

## Roadmap after version 1

In this order:

1. Download all photos of an event as a zip.
2. Likes.
3. Comments, which the host can delete.
4. Albums inside an event.
5. Face recognition ("photos I'm in"). Opt-in per event by the host, and only guests who opt in are matched. Needs owner approval.

## Out of scope

Video. Public or discoverable events. Native mobile apps.

## Needs owner approval

These changes never merge without the owner's review:

- Who can see or upload to an event (access rules, links, auth).
- Deleting or migrating stored data, including the expiry job.
- Anything that adds cost.
- The factory's own workflows and permissions.
- This file.
