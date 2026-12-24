# Architecture

photo-app is a small core with features that plug into it, like Simon Willison's `llm` and Datasette, but with a static registry: a plain array, with no dynamic loading. This page describes that shape and the rules `test/architecture.test.ts` checks. Every route lives in a feature, apart from a few site-wide ones in `src/index.ts`, plus the password form and the answer for `/e/` paths no route takes. To add a feature, copy the guestbook below.

## Core and features

`src/core/` holds what every feature shares: the row types (`src/core/db-rows.generated.ts`), `EventRow` and `EVENT_COLUMNS`, finding an event and checking access, host sessions, the HTML helpers, the layout and the email layout. It also holds `feature.ts`, which defines the `Feature` type and the hook names. Core never imports a feature.

Each feature lives in `src/features/<name>/`:

- `index.ts` is the feature's only front door. It exports a `Feature` with its name, its Hono routes, its base path, any hooks and any scheduled jobs. A feature with no routes of its own, like stats, leaves out `basePath` and `routes`. Other features import only this file.
- `routes.ts` is a `new Hono<AppEnv>()`. It parses input into precise types, calls queries and renders views. The logic lives here or in plain functions beside it. There is no service layer.
- `queries.ts` is the only file in the feature that uses `env.DB` or `env.PHOTOS`. With the `FEATURE_FLAG_PRESIGNED_URLS` flag on, browsers also read and write photo files in R2 themselves: see `docs/presigned-urls.md`.
- `views.tsx` is JSX only, with no `env`, no `Request` and no queries.

`src/features/index.ts` is the registry, a plain array of features. Only `src/index.ts` imports it. Its lines are sorted by name, except where a feature's parts on a page need another place: registry order decides where parts appear within a spot, and also the order the scheduled jobs run in. `src/index.ts` mounts each feature with `app.route(basePath, feature.routes)` and runs each feature's scheduled jobs from `scheduled()`. Middleware puts the loaded event on the context (`c.var`), along with `emit`, which passes an announcement to every feature that reacts to it.

Before any route, `siteGate()` in `src/core/site.ts` finds the request's site from its hostname, read once by `requestHostname` without a trailing dot: the main site, or a company with a row in `site_hostnames`, whose hostnames a CHECK keeps lowercase with no trailing dot. A company's address answers only a guest's paths (`/e/`, `/i/`, `/download/`, `/unsubscribe/` and the files a guest page loads), and every other path there is not found. A path with an event token answers only on the event's own site: elsewhere it is not found, except that on the main site the event's host still reaches it and a guest's page visit is redirected to the company's address. On `/e/` the gate runs the event preload, which looks up the hostname in the same query, so it adds no round trip for a guest. A not-found page on a company's address, from the gate or any route, names the company's app and wears its live theme instead of ours, at the cost of one query on that 404.

Event routes under `/e/:token` share middleware that loads the event and applies the link, password, invite-only and reveal rules. Host routes under `/host` share host-session middleware that checks the host owns the event. A route that needs the paid plan puts the one paid-plan check, `paidOnly`, in front of its handler.

Features talk to each other through hooks, of two kinds. Contributions are things the core builds from every feature, such as cards on the host event page, files in the zip and nightly jobs. Announcements are events in the Datasette sense: a feature calls `c.var.emit("guestContributed", …)` and other features react, so a feature never imports another just to tell it something happened. Add a hook only when a move needs it, and don't design hooks that nothing calls yet.

## A feature to copy: the guestbook

The guestbook was the first feature to move out of the old flat files, so copy it. Its four server files are in `src/features/guestbook/`, and its browser code is in `client/` beside them (see Browser code below):

- `index.ts` exports `guestbook`, a `Feature` with its name, `EVENT_BASE_PATH` as its base path, its routes, its `zipFiles` hook, its `css`, and its section and tab on the guest event page (see below).
- `routes.ts` is the Hono sub-app. Each route lists its gates and then a short handler that passes parsed values (the event, the request, a message id) to a plain function.
- `queries.ts` holds every D1 and R2 call, and turns rows into precise types like `Note` and `Voice`.
- `views.tsx` is the JSX, plus its styles and the note and voice limits it shows. `routes.ts` imports the limits from it, since a view may not import routes.

To add a feature, add its line to `src/features/index.ts`. `src/index.ts` mounts every feature before its own last two routes, the password form and `/e/*` (see below), so a feature's routes answer first. `EVENT_BASE_PATH` only matches a 32-character share token, so other `/e/` paths, like the sample event at `/e/demo`, still reach their own routes.

### How a route picks its gates

Attach gates to each route, as in `routes.get("/guestbook", eventGate(), handler)`. Never use `routes.use()`: mounted under `/e/:token`, it would also run on every other route under `/e/`.

- `eventGate()` from `src/core/access.ts` runs the gates in this order: it preloads the event with what every gate needs to know (its password, whether it is invite-only and whether the visitor's cookie holds an invite), so all of them share one query. It refuses an invite-only event without an invite (404), and refuses a password-protected one without the password (401). A GET for a page people open straight from a link (the event page, `/slideshow` and `/album`) gets the invite email form or the password form with that refusal, and everything else gets a bare one. The invite form is a 200 on the event page and a 404 on the other two, and `c.var.isInviteForm` keeps a company's address from swapping it for its not-found page. The password form carries which of the three pages was asked for, and a right password goes on to it. Then it answers 404 to HEAD and to a percent-encoded path, which no event route answers, loads the event and puts it on `c.var.event`. It reads the token from the path as sent, not from `c.req.param("token")`, because Hono decodes the path and the gates must check the same token that loads the event. Handlers use `c.var.event` and never look the event up again. It also sets `c.env` to the env the preload returned, so a request for one photo, such as its file, likes or comments, reuses the photo row fetched in the same query as its event.
- `eventGate({ password: false })` keeps the invite check but skips the password, which is what the event manifest needs.
- Routes for one host event sit under `HOST_EVENT_BASE_PATH` (`/host/events/:id`) and take `ownedEventGate()` from `src/core/host-session.ts`. It answers 404 to HEAD and to a percent-encoded path, then runs `ownedEvent`: a page asked for with no session, for another host's event or for a missing one gets the same 404 page, which says only the host can open it, and a form posted with no session goes to `/login`. That page's link adds `?sign-in` to the address, which sends anyone who isn't the event's host to `/login?next=`, for any event number. Handlers get the event as an `OwnedEvent` on `c.var.event`. A personal event (no `site_id`) has one host, its creator (`host_email`). A company event belongs to the company: its hosts are the current members in `site_members`, and its creator only while still a member. `eventHost` decides the same for the guest page, and `/host` lists the same events. `OwnedEvent.signed_in_email` is the host acting now: prepaid credits, Stripe's email and "Email me" links use it, while emails the app sends on its own still go to the creator. The upgrade link, `GET /host/events/:id/upgrade`, puts one step in front of it: the limit emails link there, so a signed-out GET goes to `/login?next=` instead of 404.
- Routes that run before any event gate, like `/e/demo` and `/i/:token`, or that sit outside `/e/`, like `/unsubscribe/:token`, take no `eventGate` at all.
- `POST /e/:token/invite-link` takes `inviteLinkGate()` instead, because a visitor without an invite asks for their link there. It lets the request through, except for a percent-encoded path, which meets the same gates and 404 as in `eventGate()`.
- A route for one photo calls `viewablePhoto()` from the photo files feature. It returns a `ViewablePhoto`, or null when the visitor may not see the photo, and the route answers 404. The queries behind photo files, likes, comments and reports take a `ViewablePhoto` and not an id, so a route that skips the check doesn't compile. `test/visibility-all-states.test.ts` compares every surface with the rule for every photo state, reveal setting and kind of visitor.
- `paidOnly(refusal)` goes after `eventGate()`, only on the routes that need the paid plan, and takes the feature's own refusal. Paid features refuse differently today: the guestbook answers 403 "This event has no guestbook." to new notes and voice messages but still lists, plays and zips the old ones, while the slideshow answers 404.

Register only the methods a route answers. Any other method, and any `/e/` path no route answers, reaches `refusedOrNotFound` on `/e/*`. It gives the invite or password refusal the visitor would meet on a route, or else the not-found page, so a GET on `/e/:token/digest` of a password-protected event gets 401 like the POST does. The password form, `passwordForm` on `/e/:token/password`, takes any token and every method: a POST checks the password and reads `page`, which only ever names one of those three pages, and any other method gets 404 once the invite check passes. Both read the path as sent, so a percent-encoded path gets the same answer as before Hono decoded it. `test/unrouted-paths.test.ts` pins these answers.

In `test/access.test.ts`, each route's row is keyed by the method and path that `app.routes` reports, such as `GET /e/:token{[0-9a-f]{32}}/guestbook`. A new route needs a new row.

### How a contribution is declared and collected

A contribution is an optional field on `Feature`. The guestbook declares `zipFiles: (env, event) => guestbookEntries(env, event, "guestbook/")`, which adds its notes and voice files to the host's photos zip. `src/index.ts` collects every feature's hook into `ZIP_FILES` and middleware puts it on `c.var.zipFiles`, where the photos zip route in `src/features/photo-files/routes.ts` reads it and decides when the host gets them. Core, pages and other features never import the registry, so whatever they need from features is handed to them like this. Scheduled jobs work the same way: a feature sets `scheduled`, and `scheduled()` in `src/index.ts` awaits each one in registry order. A job that throws is logged with its name and error message, the rest still run, and the run then ends in an error naming the failed jobs. A run where every job finished records its time in `job_runs`, and `/health` shows it as `nightly_finished_at`. The expiry feature's `scheduled` holds today's nightly jobs: deleting expired events and old sign-ins, expiry warnings, then digests, recaps and host summaries. Its steps and the events or emails inside each step fail the same way: one is logged and skipped, the others go ahead, and the step throws at the end.

Styles work the same way. The site serves one stylesheet at one hashed URL: the shared rules in `src/pages/styles.ts`, then each feature's `css` in registry order. A browser's first visit to a guest page gets the same rules inside the page instead, so the first paint doesn't wait behind the photos. The `styles` cookie says which version it was sent. Marketing pages add a second one, `MARKETING_CSS` in `src/pages/stylesheet.ts`, so guests and hosts never wait for its rules. The guestbook sets `css: GUESTBOOK_CSS` from its `views.tsx`. `src/index.ts` joins them and passes the result to `setStylesheet` in `src/pages/stylesheet.ts`, which returns the URL to serve it at. Pages ask for that URL when they render, with `stylesheetUrl()` or `stylesheetLink()`, and never at import: `src/index.ts` sets it only after every other module has loaded. A feature's rules come after every shared rule, so they win a tie with one.

A paid company event adds its company's theme on top. `src/core/theme.ts` parses the site's live `site_themes` row, which comes with the open event in the same query, and writes it out as CSS variables with an `html` prefix so they win over the shared rules. The site-theme feature serves that CSS at `/e/<token>/theme/<hash>.css` and the theme's logo beside it, so the event link's gates cover them. The company's logo in the event page's band is the page's own markup, styled by `COMPANY_LOGO_CSS` in the site-theme feature. No other event has a logo or a colour of its own. The `wrapper` and `logo` columns on `events` and the `host_brands` table are left from when hosts could choose them, and nothing reads or writes them. The screens a guest sees before getting in (password, invite-only, the invite link's reply) carry the same CSS inline in a `<style>`, since the file sits behind those gates. On a company event the app's name from the theme replaces ours in tab titles, link previews (`og:site_name`), the manifest and the slideshow. Its link previews show the theme's own preview image from the company's address, served at `/site-previews/<site id>/<file>` outside the event link so a chat app can fetch it, or no image when the theme has none. A company's address never serves our `/preview.png`. A theme's app icon replaces ours in every page's icon links and in the manifest. It is served at `/site-icons/<site id>/<file>`, outside the event link, so a phone saving it to the home screen never meets a password or invite gate; the route serves only the site's live icon, and only on that site's address or ours. The privacy, terms, not-found and offline pages on a company's address take the site's live theme from `findCompanySite`, whether or not the event is paid, and the privacy and terms pages add a line saying we store the photos for the company, with a link to its own policy when the theme has a `privacyUrl`.

`styles.ts` keeps what more than one feature or page uses: tokens, base elements, layout, sheets, the host pages' look, and the parts of the event page that the landing page's phone mock or the join screen also show, such as the band, the toolbar and the shutter. Rules that only one feature uses live in that feature, except where a later shared rule with the same specificity must still override them. The forced-colours block overrides the event page's focus outlines, the reduced-motion rule for sheets stops a new photo's fade-in, and the wide-screen sheet rule overrides the delete sheet, so those rules stay in `styles.ts`, and the rest of the delete sheet stays with them. Before moving a rule out of `styles.ts`, check that no later shared rule with the same specificity matches the same element and sets the same property; if one does, the move would change which rule wins, so leave it in `styles.ts`.

The host event page is four pages: Share at `/host/events/:id`, then Look, Settings and Stats at `/guest-page`, `/settings` and `/stats` under it. Each page shows only its own groups but carries every sheet, and its script adds `?from=<page>` to each form it sends, so a route that ends with `backToHostPage` from `src/core/host-pages.ts` brings the host back to the page the save came from.

The host event page takes parts from other features the same way. A feature sets `hostEventPage` to what it adds there, and each field is one fixed spot on the page: `css` joins the page's own inline styles, after the stylesheet, `shareAction` is a button in the Share group, `guestPageNote` is a line at the top of the Look group, `settingAfterJoin` is a setting in the Settings group after "Who can join", `sheetAfterJoin` is a sheet after the "Who can join" sheet, `settingBeforeJustMe` is a setting in the Settings group before "Just me", `sheetBeforeJustMe` is a sheet before the "Just me" sheet, `sheet` is a dialog after the page's own sheets that one of the part's settings opens, and `shareSheet` is the one its `shareAction` opens. A setting is data (`Setting` in `src/core/setting.ts`): its words, its value, the sheet it opens and, in `edit`, where Edit event offers it on the event page, so both draw from one description. The functions take the `OwnedEvent`. Messages is the example:

```ts
hostEventPage: {
  css: MESSAGES_CSS,
  shareAction: () => MessagesButton(),
  shareSheet: (event) => MessagesSheet({ event: messageEvent(event) }),
},
```

`src/index.ts` collects them into `HOST_EVENT_PAGE_PARTS`. Middleware puts that list on `c.var.hostEventPageParts` for the page's routes. The page places parts in `FEATURES` order, so a feature's line in the registry decides where it lands among others in the same spot. That is why challenges sits after messages in the registry, out of name order: its styles come after messages' and before reveal's. When a move needs a spot the page doesn't offer yet, add a field for it, named for where it lands. The stats card isn't a part, because the page's header shows the same counts, so the page loads `eventStats` once and places the card itself. The print kit adds nothing, since the page only links to its routes.

A host part that needs data sets `load`, like a guest page part (see below). The page reads its own data, the time of the last photo and the photos waiting for review, held or reported, in one `env.DB.batch`. `load` gets the env and the `OwnedEvent`, and adds one statement to the end of that batch, or returns null when the part has nothing to show. When the batch is back, the page calls `render` with that statement's result, and it returns the spots to fill: `settingAfterWelcome`, a row in the Look group after the welcome note, `sheetAfterWelcome`, a sheet after the welcome note's sheet, and `joinSheetSection`, inside the "Who can join" sheet after the invite-only switch. Challenges fills the first two with its row and its list of prompts, and returns null for a Just me event, where only the host adds photos. Photo map fills the same two with its switch and a count of the photos that have a location, and returns null for a free event. Invites fills `joinSheetSection` with the invited guests, and returns null unless the event is invite-only; the "Who can join" sheet shows only on a paid plan, so the list does too. Reveal needs no data, so it sets `settingAfterJoin` and `sheetAfterJoin`, and shows them only on a paid plan. `renderHostEventPage` in the page's `routes.ts` takes the parts as an argument, so `test/host-event-page-parts.test.ts` can count its D1 round trips.

The guest event page takes parts the same way, from `eventPage`. Its styles have two places, named for where they land. `cssBeforeStylesheet` joins the page's inline styles in their own `<style>` in the head, before the stylesheet, so a shared rule still wins a tie with it. `cssAfterStylesheet` goes in the `<style>` after the stylesheet, so it wins a tie with a shared rule. `noticeBeforeStrips` is a short notice below the band, before the strips. It takes `env`, for feature flags, the `OpenEvent` and whether the viewer is the host. Photo map fills it to tell whoever is adding photos that the event saves where they were taken. `tabAfterMine` is a tab between Mine and Highlights, for a view of the whole event. `section` is placed below the photos and before the digest form. It takes the `OpenEvent` and whether the viewer is the host, and returns nothing when the feature has nothing to show there. `settingInYourName` is a setting inside the "Your name" sheet, for one that needs nothing from the database. It takes the `OpenEvent` and whether the viewer is the host. Notifications fills it for guests. `sheetAfterYourName` is a sheet placed after the "Your name" sheet. It takes the `OpenEvent`. Expiry fills it with the sheet that warns guests the photos will be deleted, and leaves it empty more than 14 days before expiry.

A part that needs data sets `load`. The page reads all its data in one `env.DB.batch`, so a part never runs a query itself. `load` gets the env and an `EventPageViewer`: the event, whether the viewer is the host, their guest id, whether they see every guest's photos, and whether the event has revealed everyone's photos yet. The page decides that once, so a part never reads the clock itself and the grid and the parts always agree. `load` returns null when the part has nothing to show, and the batch then carries nothing for it. Otherwise it returns one statement, which the page adds to the end of its batch, and a `render` function. When the batch is back, the page calls `render` with that statement's result, and it returns the spots to fill: `tab`, a button after the album tabs, `strip`, placed below the band and cover and above the toolbar, and `settingInYourName`, a setting in the "Your name" sheet that shows only once the viewer has a name. A spot left out shows nothing, and the row of tabs shows whenever a part adds one. The feature's `queries.ts` builds the statement and turns the result into the feature's own types, so the page never sees the rows. Neither `load` nor `render` is async, so the page waits on nothing but its one batch.

The guestbook is the example. One function, `hasGuestbook`, decides that a paid event that isn't just-me has a guestbook, and both its section and its tab use it:

```ts
eventPage: {
  section: (event, isHost) => (hasGuestbook(event) ? Guestbook({ token: event.share_token, isHost }) : null),
  load: (env, { event }) => ({
    statement: messageCountStatement(env, event.id),
    render: (result) => (hasGuestbook(event) ? { tab: GuestbookTab({ count: messageCount(result) }) } : {}),
  }),
},
```

The challenges feature adds its strip the same way, with its styles in `cssBeforeStylesheet`. The reveal band is a strip too, and comes after the challenges strip because reveal comes later in the registry. It puts its styles in `cssAfterStylesheet`. Faces fills `settingInYourName` with the "Find photos I'm in" switch once the host turns faces on, and puts the host's switch for it in `settingBeforeJustMe` and `sheetBeforeJustMe`. The page still counts other guests' photos for its own empty state, so reveal reads the same count with its own statement rather than sharing the page's. Reveal loads only while `revealed` is false.

`src/index.ts` collects the parts into `EVENT_PAGE_PARTS`, and middleware puts that list on `c.var.eventPageParts`. The page's route calls each part and hands the results to `EventBody` as `tabs`, `strips`, `settingsInYourName` and `sections`, because `views.tsx` may not import `OpenEvent` from `src/core/queries.ts`. `guestEvent` in the page's `routes.tsx`, which `test/event-page-round-trips.test.ts` calls outside the gates to count D1 round trips, can't reach `c.var`, so it takes the parts as an argument, and the test passes the parts that load data: challenges, faces, guestbook and reveal. The sample event at `/demo` has no `OpenEvent`, so it renders only the parts' styles.

### How an announcement is declared and reacted to

An announcement is a name and a payload, listed in `Announcements` in `src/core/feature.ts`. There is one so far: `guestContributed: { eventId: number }`, for a guest adding a note, a voice message or a photo the event already has. A route handler hands `c.var.emit` to the plain function that needs it, which awaits `emit("guestContributed", { eventId: event.id })`. The guestbook's `created` and photo-files' `claimKnownPhoto` do this.

A feature reacts by setting `on`, with a function for each announcement it cares about. The function gets the env and the payload. The plans feature emails the host when the event nears or passes its guest limit:

```ts
on: {
  guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
},
```

`src/index.ts` collects every feature's `on` into `REACTIONS`, and the `emit` that middleware puts on `c.var` hands each reaction to `c.executionCtx.waitUntil` and returns at once, so reactions run after the response goes back, and one that throws is logged and never fails the request. A test that checks what a reaction did calls the app with `createExecutionContext` and waits with `waitOnExecutionContext` from `cloudflare:test`, as `test/plans.test.ts` does. An announcement returns nothing, so when the caller needs an answer it calls the other feature directly: a new photo still calls `countUploader` from plans, because the upload needs to know whether the photo is shown or held. When it says a limit email may be due, the upload hands `emailHostAtLimits` to `waitUntil` the same way. Add a name to `Announcements` only when a feature has something to announce and another reacts to it.

## Browser code

Code that runs in the browser lives in two kinds of folder. A feature's own browser code is in `src/features/<name>/client/`, and code that several features share stays in `src/client/`. The one page script left in `src/client/` is `offline.ts`, which every page loads. A page script and the helpers only it uses live together in its feature's folder; when a second feature needs one of those helpers, move the helper to `src/client/`. A feature's browser code never imports another feature's, so `feature-client-imports-feature-client` below fails until the helper moves. Both kinds of folder have the same layout:

- Each top-level file without a leading `_` is a page script. `scripts/build-client.ts` bundles each one on its own, and a page asks for it by its file name, as in `clientScriptUrl("guest")`. Two page scripts with the same name, in any folders, fail the build.
- A `_` module, such as `src/features/event-page/client/_flight.ts`, holds pure logic. It works only on the values it is given and never touches a browser global, and a unit test in `test/` imports it, so it can be tested without a browser.
- A file in the `dom/` folder touches the page: it reads `document`, `window` or another browser global, or calls methods on elements. It has no `_` because the build doesn't look inside the folder. Unit tests can't reach it, so when it starts deciding something, move that decision into a `_` module and test it there.

`src/client/tsconfig.json` typechecks every client folder with the browser's DOM types, and the root `tsconfig.json` leaves them all out, so server code is checked without them. Server code never imports browser code: the server rules below read only server files, which leave out every client folder, so such an import fails the test that resolves every import between server files.

## Hooks

The fields a feature can set, one line each. `test/hooks-docs.test.ts` fails when a hook has no line here or a line names something that is no longer a hook.

### Feature

- `basePath`: where the feature's routes mount. Leave it out with `routes` when there are none.
- `routes`: the feature's Hono app, mounted at `basePath`.
- `zipFiles`: files added to the host's photos zip, under the feature's own folder.
- `earlyStarts`: reads to start beside the access check, for a GET of one path under the event link. They work from the event as an earlier request saw it, and `earlyRead` in `src/core/early-reads.ts` uses the answer only when the checked event and visitor match.
- `css`: rules added to the site's shared stylesheet, after the shared rules.
- `hostEventPage`: parts the feature adds to the host event page.
- `eventPage`: parts the feature adds to the guest event page.
- `assistantCards`: the AI assistant's card for the host home page and for the host event page.
- `on`: functions that react to announcements.
- `scheduled`: a function the nightly job runs.
- `everyFiveMinutes`: a function that runs every five minutes, for work that can't wait for the night.

### HostEventPageParts

- `css`: rules for the host event page.
- `guestCountInHeader`: the guest count in the event header, given the guests who count toward the plan and the plain "12 guests" line. The first part that sets it wins; without one the plain line shows.
- `cardAfterChecklist`: a card under the checklist, given the same things as `cardAfterHeader`.
- `cardAfterHeader`: a card after the event header, above the share card. It gets the page's URL, the visitor's country and the number of guests counted too. Every filled spot comes last, for a card that shows loaded data.
- `shareAction`: an action shown with the share link.
- `guestPageNote`: a line at the top of the Look group that isn't a setting, such as the company theme's.
- `settingAfterJoin`: a setting in the Settings group, after "Who can join".
- `sheetAfterJoin`: a sheet after the "Who can join" sheet.
- `settingBeforeJustMe`: a setting in the Settings group, before "Just me".
- `sheetBeforeJustMe`: a sheet before the "Just me" sheet.
- `sheet`: a sheet one of the part's settings opens, on the host event page and in Edit event. It gets the page's URL, the visitor's country and every filled spot too, for a sheet that shows loaded data.
- `shareSheet`: a sheet the part's `shareAction` opens, on the host event page only.
- `load`: a statement for the page's one D1 batch and what to show from its result, or null when the part has nothing to show.

### HostEventPageSpots

- `cardAfterHeader`: a card right after the event header, before the parts' own `cardAfterHeader`.
- `cardAfterShare`: a card after the "Share with guests" group.
- `sheetAtEnd`: a sheet at the end of the page, before the parts' sheets.
- `settingAfterWelcome`: a setting in the Look group, after the welcome note.
- `sheetAfterWelcome`: a sheet after the welcome note's sheet.
- `joinSheetSection`: a section of the "Who can join" sheet, after the invite-only switch.
- `prepaidEvents`: the host's unused packs and gifts that would make this event bigger, one entry per size. Plans fills it, and reads it back in its own plan card and upgrade sheet.

### EventPageParts

- `cssBeforeStylesheet`: rules for the guest event page, inline in its head before the stylesheet.
- `cssAfterStylesheet`: rules for the guest event page, inline in its head after the stylesheet.
- `noticeBeforeStrips`: a short notice below the band and cover, before the strips. It needs no data, so it takes `env` for feature flags, the event and whether the viewer is the host.
- `tabAfterMine`: a tab between Mine and Highlights.
- `section`: a section of the guest event page.
- `settingInYourName`: a setting in the "Your name" sheet that needs nothing from the database.
- `sheetAfterYourName`: a sheet after the "Your name" sheet.
- `load`: a statement for the page's one D1 batch and what to show from its result, or null when the part has nothing to show.

### EventPageSpots

- `tabAfterMine`: a tab right after "Mine", for a tab that depends on the part's loaded data.
- `tab`: a tab after the album tabs.
- `section`: a section after the parts' own sections, for one that depends on the part's loaded data.
- `strip`: a strip below the band and cover.
- `settingInYourName`: a setting in the "Your name" sheet, after the invite button, shown only to a viewer with a name.

### Announcements

- `guestContributed`: a guest added something to an event.

## Rules

`test/architecture.test.ts` reads every server file (everything under `src/` except `src/client/` and `src/features/*/client/`), the browser code and the tests, and fails when one breaks a rule. Every rule holds for every file, with no list of exceptions. Type-only imports count as imports.

- `import-cycle`: the file imports itself through a chain of other files. The failure shows the shortest loop, so you can see which import to break.
- `storage-outside-queries`: the file uses `env.DB`, `.prepare(`, `.batch(` or `env.PHOTOS`, and isn't a `queries.ts`.
- `view-uses-server-code`: a `views.tsx` imports a `queries.ts` or `routes.ts`, or uses `env` or `Request`.
- `core-imports-feature`: a file in `src/core/` imports anything in `src/features/`.
- `feature-imports-feature-internals`: a file in one feature imports a file in another feature other than its `index.ts`.
- `registry-out-of-sync`: a folder in `src/features/` is missing from `src/features/index.ts`, or the registry imports a feature that has no folder.
- `registry-imported-outside-index`: a file other than `src/index.ts` imports `src/features/index.ts`.
- `pure-module-uses-browser-global`: a `_` file at the top of `src/client/` or of a feature's `client/` uses a browser global such as `document`, `window`, `navigator`, `location` or `localStorage`. Comments, strings, properties like `page.location`, and the file's own parameters and variables don't count.
- `pure-module-untested`: no file in `test/` imports a `_` file at the top of `src/client/` or of a feature's `client/`. A page script importing it, or a test reading its text with `?raw`, doesn't count.
- `feature-client-imports-feature-client`: a file in one feature's `client/` folder imports a file in another feature's `client/` folder. Browser code that two features need belongs in `src/client/`.
