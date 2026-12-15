# Map of the source files

One line per file under `src/`, saying what it is for. `test/source-map.test.ts` fails when a file has no line here or a line names a file that no longer exists, so add, rename or remove lines along with the files.

Each line starts with the file's path in backticks, then a colon. A line may name several files, separated by commas.

## src/

- `src/index.ts`: the Worker's entry point. Matches each request's path to a route handler and runs the scheduled jobs.
- `src/env.d.ts`: types for the Worker's bindings: the D1 database, the R2 bucket and the secrets.
- `src/invites.ts`: invite-only events: switching it on, adding and removing invited guests, each guest's own invite link, and emailing it on request.
- `src/host.tsx`: the routes under `/host/events/` that haven't moved into features yet, behind `ownedEvent`.
- `src/host-review.tsx`: approving or deleting photos waiting for review, held photos over the free limit, and reported photos.
- `src/stats.tsx`: counting an event's photos, guests and busy hours, and the stats card on the host page.
- `src/messages.tsx`: ready-made messages the host can copy or share: invite, reminder, last call and thank-you.
- `src/print-kit.tsx`: the printable QR cards, table tent and welcome sign, the QR file and the kit's one-line instruction.
- `src/wrapper.tsx`: the band colour picker sheet, the colour's CSS, and the head tags of guest pages.
- `src/reveal.tsx`: the surprise reveal: when guests see each other's photos, the host's form, and the band and waiting page guests see.
- `src/challenges.tsx`: photo challenges: the host's prompt list, the suggestions, and the strip guests see.
- `src/plans.ts`: plans and guest limits: counting guests, holding photos past the limit, paid-only features and the limit emails.
- `src/checkout.tsx`: upgrading an event: the upgrade card and sheet, starting Stripe Checkout and the Stripe webhook that marks it paid.
- `src/expiry.ts`: event lifetimes and the scheduled emails: extending, expiry warnings and deletion, guest digests, recaps and host summaries.
- `src/demo.tsx`: the sample event a visitor can try from the landing page, where nothing is saved.
- `src/demo-photos.tsx`: the drawn sample photos the demo event shows.
- `src/photo-routes.ts`: matches photo paths under `/e/` to their handlers.
- `src/photo-upload.ts`: receiving an uploaded photo, and recognising a file already uploaded.
- `src/photo-files.ts`: serving thumbnails, display copies and originals to people allowed to see them, and the zip downloads.
- `src/icons.ts`: the SVG icon symbols and the app icon PNGs, generated once.
- `src/fonts.ts`: the band's font, embedded as base64.

## src/core/

What every feature shares. Core never imports a feature: `docs/architecture.md` has the rules.

- `src/core/event.ts`: what every feature knows about an event: `EventRow`, `EVENT_COLUMNS` and the event's lifetime, its plan, the share token, the guest's cookie and id, and hashing event passwords.
- `src/core/queries.ts`: core's D1 queries: finding an event by its link as an `OpenEvent`, preloading it and a photo for a request, finding a password-protected or invite-only event, checking an invite, counting password attempts, reading a session, and the only two queries that check a host owns an event: one event as an `OwnedEvent`, and the host's list of events.
- `src/core/access.ts`: the gates in front of every `/e/` route: the invite-only check and its email page, the password check with the password page and form, and `eventGate` and `paidOnly`, the middleware that applies them to a feature's routes.
- `src/core/feature.ts`: the `Feature` type every feature exports, `AppEnv`, `EventEnv` and `HostEnv` for its Hono routes, the event and host event base paths, and the zip hook.
- `src/core/host-session.ts`: the host's session cookie and reading it, `eventHost`, and `ownedEvent` and `ownedEventGate`, which load an event only for its own host, and the name a guest or host acts under.
- `src/core/host-layout.tsx`: the app bar shared by host pages.
- `src/core/layout.tsx`: the page layout, sheet header, rendering and streaming pages, and the event's band colours.
- `src/core/html.ts`: HTML escaping, page responses, security headers, the QR code, web app install files and shared formatting.
- `src/core/toast.tsx`: the toast element pages include for short messages.
- `src/core/join-screen.tsx`: the join screen layout shared by the name, password and invite-only screens, with the event's date, photo count and cover when the guest may see them.
- `src/core/email.ts`: the shared HTML and plain-text layout of every email.
- `src/core/zip.ts`: streaming a zip file and describing its size.
- `src/core/photos.ts`: file extensions and download file names for photos.
- `src/core/comment-format.ts`: small formatting helpers shared by the server and the browser: initials, alt text, day labels and times.
- `src/core/client-scripts.ts`: serving the built browser scripts and the stylesheet at hashed URLs.
- `src/core/client-scripts.generated.ts`: generated by `scripts/build-client.ts` from `src/client/`; holds the bundled browser scripts. Not checked in.
- `src/core/db-rows.generated.ts`: generated by `scripts/db-rows.ts` from `migrations/`; one row type per table. Checked in; `npm test` fails when it is stale.

## src/features/

One folder per feature, each listed in the registry. `docs/architecture.md` describes the pattern.

- `src/features/index.ts`: the registry, a plain array of every feature. Only `src/index.ts` imports it.
- `src/features/auth/index.ts`: the sign-in feature: its routes at the site root.
- `src/features/auth/routes.ts`: host sign-in by emailed link or code, and sign-out.
- `src/features/auth/queries.ts`: the D1 rows for login tokens, sign-in limits and sessions.
- `src/features/auth/views.tsx`: the sign-in page and its message pages.
- `src/features/guestbook/index.ts`: the guestbook feature: its routes under the event link, its folder in the host's photos zip, and the Guestbook tab and section for the event page.
- `src/features/guestbook/routes.ts`: the guestbook routes: written notes and voice messages, playing and deleting them, and the host's guestbook zip.
- `src/features/guestbook/queries.ts`: the guestbook's D1 rows and the voice recordings in R2.
- `src/features/guestbook/views.tsx`: the Guestbook tab and section on the event page, and the note and voice length limits.
- `src/features/host-event-page/index.ts`: the host's event page feature: its routes under `/host/events/:id`, and the page itself for the upgrade link, which still lives in `src/host.tsx`.
- `src/features/host-event-page/routes.ts`: the host's event page and the settings that each save one thing: details, welcome note, checklist, cover photos, just-me, approval, password, faces, the download link email and revoking the link.
- `src/features/host-event-page/queries.ts`: the D1 reads behind the host's event page, and the updates its settings make.
- `src/features/host-event-page/views.tsx`: the host's page for one event, putting its cards and sheets together.
- `src/features/host-event-page/settings.tsx`: the host event page's checklist and settings groups and sheets, and the checklist items.
- `src/features/host-event-page/settings-forms.tsx`: the forms inside the host's settings sheets: welcome, details, switches, invites, password and extend, and the welcome note limits.
- `src/features/host-event-page/styles.ts`: styles for the host's event page.
- `src/features/host-home/index.ts`: the host home feature: its routes at `/host`, and the event name limit and date check the host event page reuses.
- `src/features/host-home/routes.ts`: the host's home page, the new event form and creating an event.
- `src/features/host-home/queries.ts`: the D1 insert for a new event.
- `src/features/host-home/views.tsx`: the host's home page listing upcoming and past events, and the new event page and sheet.
- `src/features/photo-actions/index.ts`: the photo actions feature: its routes under the event link, and removing a photo for the host's review.
- `src/features/photo-actions/routes.ts`: things done to a photo: likes, comments, albums, highlights, cover, reports and deleting.
- `src/features/photo-actions/queries.ts`: the D1 rows for likes, comments, albums, highlights, cover and reports, and deleting a photo's rows and files.
- `src/features/slideshow/index.ts`: the slideshow feature, and the page builder the sample event reuses.
- `src/features/slideshow/routes.ts`: the slideshow page and its photo feed, under the event link.
- `src/features/slideshow/queries.ts`: the photo feed and album rows the slideshow reads.
- `src/features/slideshow/views.tsx`: the full-screen slideshow page for the venue screen.
- `src/features/event-page/index.ts`: the guest event page feature: its routes under the event link, and the page, limits and sort options the sample event and the photo routes reuse.
- `src/features/event-page/routes.tsx`: the guest event page routes: the page itself and its grid fragments, the name form, the web app manifest, upload failure reports and guest faces.
- `src/features/event-page/queries.ts`: the guest page's D1 reads in one round trip, the photo grid's SQL (which photos a guest may see, tabs, sorting and paging), the join screen details, upload failures and face opt-ins.
- `src/features/event-page/page.ts`: the props the guest page is built from, and the sort options, tabs and paging cursors the photo grid is read with.
- `src/features/event-page/views.tsx`: the guest event page's document and body, and the selection and photo size limits.
- `src/features/event-page/header.tsx`: the top of the guest event page: preview and admin bars, the band, welcome note, toolbar and sort chips.
- `src/features/event-page/sheets.tsx`: the guest page's sheets and the name form.
- `src/features/event-page/tile.tsx`: one photo tile in the grid.
- `src/features/event-page/viewer.tsx`: the markup of the full-size photo viewer, and the comment length limit.

## src/pages/

- `src/pages/landing.ts`: the landing page.
- `src/pages/landing-copy.ts`: the landing page's words.
- `src/pages/landing-styles.ts`: the landing page's styles.
- `src/pages/signin-sheet.ts`: the host sign-in sheet and its script.
- `src/pages/styles.ts`: the shared stylesheet for app pages.
- `src/pages/not-found.ts`: the "link not working", error and offline pages.
- `src/pages/privacy.tsx`: the privacy policy page.
- `src/pages/terms.tsx`: the terms page.

## src/client/

Browser scripts. Files without a leading `_` are the entry points a page loads; `_` modules hold the logic, and the pure ones have unit tests.

- `src/client/guest.ts`: the guest event page: tabs, sort and filter, albums, select mode, name sheets, new-photo checks and challenges.
- `src/client/upload.ts`: the guest page's upload queue: picking, resizing, retries and the store of unsent photos.
- `src/client/viewer.ts`: the guest page's full-size photo viewer: swiping, comments, likes, highlights, download and delete.
- `src/client/guestbook.ts`: the Guestbook tab: writing notes, recording voice messages and listing them.
- `src/client/slideshow.ts`: the slideshow: timing, speed and loading the next photos.
- `src/client/host.ts`: the host's event page: sheets, cover photo picker, copying the link and the hours chart.
- `src/client/host-home.ts`: the host's home page: the new event sheet and copying event links.
- `src/client/new-event.ts`: the new event page, filling in today's date.
- `src/client/print.ts`: the print button on the print kit.
- `src/client/reveal.ts`: pages that show a reveal time in the guest's own words.
- `src/client/offline.ts`: registers the service worker that shows the offline page.
- `src/client/prepare-worker.ts`: a worker that makes photo copies off the main thread.
- `src/client/heic.ts`: decodes HEIC photos in browsers that can't, loaded only when one is picked.
- `src/client/_after-upload.ts`: what happens after a guest's uploads: the digest offer, the home screen offer and the first-upload celebration.
- `src/client/_album-sheets.ts`: the album tabs and the sheets to add, rename and delete albums.
- `src/client/_battery.ts`: whether to warn that the battery is too low for a big upload.
- `src/client/_busy.ts`: marks a button busy while its work runs.
- `src/client/_challenges.ts`: starting an upload from a challenge into its album.
- `src/client/_check-delay.ts`: how long to wait before the next check for new photos.
- `src/client/_counter.ts`: the rolling photo counter in the band.
- `src/client/_exif.ts`: reading when a photo was taken from its EXIF data.
- `src/client/_few-at-a-time.ts`: runs async work over a list with a limit on how many run at once.
- `src/client/_flight.ts`: the maths of the viewer's open, close and drag animations.
- `src/client/_frame-counter.ts`: the slideshow's photo counter.
- `src/client/_grid-keys.ts`: arrow key movement around the photo grid.
- `src/client/_guest-sheets.ts`: how the guest page's sheets close: swiping down, Escape and the back button, keeping focus inside.
- `src/client/_guestbook-recorder.ts`: recording a voice message for the guestbook.
- `src/client/_guestbook-row.ts`: one guestbook entry in the list.
- `src/client/_hours-chart.ts`: the host's busy-hours chart in the viewer's time zone.
- `src/client/_hours.ts`: shifts hourly counts into the local time zone.
- `src/client/_new-photo-check.ts`: deciding what the check for new photos asks for and which photos are new.
- `src/client/_prepare-in-worker.ts`: hands photo preparation to the worker and gets the result back.
- `src/client/_prepare.ts`: making a photo's thumbnail and display copies.
- `src/client/_preparer.ts`: picks whether to prepare photos in a worker or on the page.
- `src/client/_reveal.ts`: shows reveal times in friendly local words and reloads the page when the reveal comes.
- `src/client/_reveal-fill.ts`: fills the guest grid when the reveal happens while the page is open.
- `src/client/_scroll-restore.ts`: brings a guest back to where they were in the grid.
- `src/client/_select-mode.ts`: selecting several photos to download or delete.
- `src/client/_send-photo.ts`: sending one photo to the server, and asking whether a file is already there.
- `src/client/_sheets.ts`: opening, closing and wiring up a sheet dialog.
- `src/client/_slide-loader.ts`: loading the slideshow's next photos ahead of time.
- `src/client/_thumbnails.ts`: fading in and retrying grid thumbnails.
- `src/client/_tiles.ts`: labelling grid tiles and fetching new ones from the server.
- `src/client/_toast.ts`: shows a short message for a few seconds.
- `src/client/_today.ts`: fills date inputs marked `data-default-today` with the local date.
- `src/client/_unsent-store.ts`: keeps photos not yet sent in IndexedDB, so uploads are never lost.
- `src/client/_upload-speed.ts`: how many photos to upload at once for a connection's speed.
- `src/client/_upload-status.ts`: the upload status line and its retry button.
- `src/client/_upload-tile.ts`: the grid tile of a photo while it uploads.
- `src/client/_viewer-album-pick.ts`: moving the open photo to another album from the viewer.
- `src/client/_viewer-comments.ts`: the viewer's comments.
- `src/client/_viewer-loading.ts`: which photos the viewer fetches, at what priority, and when to retry.
- `src/client/_viewer-reactions.ts`: likes and highlights in the viewer.
- `src/client/_viewer-save.ts`: saving the open photo to the phone, through the share sheet where it can.
- `src/client/_viewer-zoom.ts`: pinch and double-tap zoom in the viewer.
- `src/client/_wake-lock.ts`: keeps the screen awake while photos upload.
