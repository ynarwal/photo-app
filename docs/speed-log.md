# Speed log

The goal is to make every action in the app at least 30% faster. This page says what was measured, what changed and what is left.

Run the measurement with `npx vitest run test/action-waits.test.ts`. It counts the waits in a row that each action makes on the database, photo storage or another site before the reply starts. Calls made at the same time count as one wait, up to the six a Worker may have open. The numbers are locked in the test, so an action that gets slower fails it.

An event's page streams: its top arrives first, and the photos follow. The table counts the waits before the page starts to arrive. For the whole page, a guest coming back to an open event went from 2 waits to 1. A guest's first visit still takes 2. An event with a password went from 6 to 2, an invite-only one from 7 to 2, and the host's own view from 3 to 2. The test locks those too.

The zip's row counts only the start of the download. All of it went from 16 waits to 15 with the test's few files, because the files are sent one after another.

The whole page for a guest coming back, photos, thumbnails, the grid, albums, the guestbook and the slideshow take one wait only on a server that has already seen the event. On a new one they still take two.

Waits are not seconds. Most of an action's time on the server goes on them, so fewer waits means a faster reply, but how much faster has to be measured on the live site after a deploy. Nothing here has been timed there yet.

## Where each action stands

<!-- waits -->
| Action | main | Now | Fewer waits |
|---|---|---|---|
| Guest with the password loads a thumbnail | 7 | 1 | 86% |
| Invited guest opens the event | 6 | 1 | 83% |
| Guest with the password opens the event | 5 | 1 | 80% |
| Host deletes ten photos | 33 | 7 | 79% |
| Host deletes a guest's ten photos | 34 | 8 | 76% |
| Guest meets the invite-only page | 4 | 1 | 75% |
| Guest meets the password page | 4 | 1 | 75% |
| Guest enters the password | 6 | 2 | 67% |
| Guest deletes a photo | 5 | 2 | 60% |
| Host deletes a reported photo | 5 | 2 | 60% |
| Host puts a photo in an album | 5 | 2 | 60% |
| Guest finishes sending a photo | 8 | 4 | 50% |
| Guest loads a thumbnail | 2 | 1 | 50% |
| Guest opens a photo | 2 | 1 | 50% |
| Guest opens albums | 2 | 1 | 50% |
| Guest opens the guestbook | 2 | 1 | 50% |
| Guest opens the slideshow | 2 | 1 | 50% |
| Guest reports a photo | 4 | 2 | 50% |
| Guest scrolls or sorts the grid | 2 | 1 | 50% |
| Host deletes a comment | 4 | 2 | 50% |
| Host deletes a waiting photo | 6 | 3 | 50% |
| Host opens prepaid events | 2 | 1 | 50% |
| Host opens print cards | 2 | 1 | 50% |
| Host opens the guest page | 2 | 1 | 50% |
| Host opens the home page | 2 | 1 | 50% |
| Host opens the new event form | 2 | 1 | 50% |
| Slideshow checks for photos | 2 | 1 | 50% |
| Host adds a challenge | 5 | 3 | 40% |
| Host asks for a sign-in email | 5 | 3 | 40% |
| Host invites a guest | 5 | 3 | 40% |
| Guest comments | 3 | 2 | 33% |
| Guest downloads the zip | 3 | 2 | 33% |
| Guest likes a photo | 3 | 2 | 33% |
| Guest opts in to faces | 3 | 2 | 33% |
| Guest plays a voice note | 3 | 2 | 33% |
| Guest reads comments | 3 | 2 | 33% |
| Guest reads likes | 3 | 2 | 33% |
| Guest signs up for the digest | 3 | 2 | 33% |
| Guest starts sending a photo | 3 | 2 | 33% |
| Guest takes a like back | 3 | 2 | 33% |
| Host approves a photo | 3 | 2 | 33% |
| Host creates an event | 3 | 2 | 33% |
| Host makes an album | 3 | 2 | 33% |
| Host opens Guest page | 3 | 2 | 33% |
| Host opens Settings | 3 | 2 | 33% |
| Host opens Share | 3 | 2 | 33% |
| Host opens Stats | 3 | 2 | 33% |
| Host opens the upgrade page | 3 | 2 | 33% |
| Host picks a cover photo | 3 | 2 | 33% |
| Host renames an album | 3 | 2 | 33% |
| Host resets the link | 3 | 2 | 33% |
| Host saves details | 3 | 2 | 33% |
| Host saves the welcome note | 3 | 2 | 33% |
| Host sets a password | 3 | 2 | 33% |
| Host sets the cover | 3 | 2 | 33% |
| Host sets the reveal | 3 | 2 | 33% |
| Host stars a photo | 3 | 2 | 33% |
| Host starts checkout | 3 | 2 | 33% |
| Host turns approval on | 3 | 2 | 33% |
| Host turns comments on | 3 | 2 | 33% |
| Host turns guest faces on | 3 | 2 | 33% |
| Host deletes an event | 4 | 3 | 25% |
| Guest sends a photo | 5 | 4 | 20% |

Not faster yet (10): guest asks for a zip link (2), guest checks for known photos (2), guest follows an invite (2), guest opens the event (1), guest opens the event again (1), guest records a voice note (3), guest saves a name (1), guest writes in the guestbook (2), host opens the landing page (1), host signs out (1).

No waits to begin with (5): host opens sign-in, visitor opens pricing, visitor opens the landing page, visitor opens the sample event, visitor opens the terms.
<!-- /waits -->

## What changed

**Read an event, its gates and the host's session in one query.** Opening a password-protected or invite-only event ran the same event lookup up to four times, on every page and every thumbnail. It now reads the event once. Host pages read the session and the event together instead of one after the other. The draft of this change would have opened an event whose password had no salt. A test caught it, and `test/access-edges.test.ts` now checks for it directly.

**Delete photos side by side.** Deleting several photos went one photo at a time. They now go together, and one that fails still doesn't stop the others. For a single photo, the reply no longer waits for its files to be cleared from storage. The nightly job already clears any that are left.

**Merge back-to-back queries.** Finishing an upload, signing in, inviting a guest, adding a challenge, filing a photo in an album and reporting a photo each asked the database several small questions in a row. They now ask together.

**Overlap reads that don't depend on each other.** Playing a voice note, starting a zip of the whole event, opting in to faces, signing up for the digest and opening the link in an upgrade email each did two things in turn that can happen together.

**Direct uploads.** Starting one checks the limits and holds its place in one transaction. Finishing one saves the photo and gives up the held place together.

**Host pages that start from the session.** The home page, new event form, new event and prepaid events page look the session up inside each query, so the session check and the data travel together. An expired session finds no rows, and the page still sends that host to sign in.

**Thumbnails and photos.** Each server remembers which event a link belongs to, and starts fetching the file while the database checks who may see it. A refused visitor gets nothing, and the file is dropped.

**Reads that start beside the access check.** The grid, albums, guestbook and slideshow start reading from the event as this server last saw it. The access check still runs every time, and the early answer is used only if the event and the visitor are exactly the same. Otherwise it is thrown away and read again. `src/core/early-reads.ts` does this.

**The event page.** For a guest who has been before, the photos are read beside the access check in the same way. Recording the visit is now a separate write, made only after the check passes, and the page doesn't wait for it.

**Ordinary uploads.** The photo's files are stored while the guest is counted towards the plan's limit. Only the photo's row waits for that answer.

**Stars in the photo viewer.** A star shows as soon as the host taps it, as likes already did, and goes back if saving fails. Comments, guestbook notes and deletes still wait, because they tell the person whether it worked.

## Left to do

- An index on `events.site_id`. The host's event list reads every event without it, on main too. That needs a migration.
- A guest's first visit to an event. The page's reads need the guest's id, which that visit creates.
- Voice notes save the file before the row. Doing both together could leave a note in the guestbook that can't be played, so that stays.
- Following an invite, asking for a zip link, checking for known photos and writing in the guestbook each take two waits: one for the access check and one that depends on it or writes something.
- Saving a name, signing out and the landing page already take one wait, which is the least they can.
- Script sizes in the browser.
- Timing real requests on the live site, before and after a deploy.
