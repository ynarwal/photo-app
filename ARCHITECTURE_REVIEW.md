# Architecture review

An audit of photo-app against the lessons of "The Architecture of Open Source Applications", done read-only on `main` at e8f47a6 (2026-12-16). Every finding cites the code it came from. Paths are relative to the repo root, and `src/features/` is shortened to the feature name where that is clear.

## 1. Executive summary

The codebase is in good health. The core-and-features shape is real and enforced by `test/architecture.test.ts`. Every route sits in the access matrix, migrations can only add, and D1 round trips are pinned by tests for the two main pages. The 1,099 unit tests run in 35 seconds on a laptop, and every app bug fix in the git history came with a test. The weak spots are in the background paths and in a few rules that are copied by hand rather than defined once.

Top risks: (1) the nightly jobs run as one unguarded chain, so one bad event stops deletion and every email, every night (F1). (2) The rule for who sees which photo is hand-written in about ten SQL strings, in two different shapes (F2). (3) Expired events are deleted through hand-kept table lists that no test checks (F3).

Quick wins: isolate and log each nightly job and item (B1). Add a schema-driven test for the deletion lists (B2). Add one cross-surface visibility test that pins today's rule everywhere (B3).

## 2. Stack and topology

- One Cloudflare Worker (TypeScript, Hono 5, server-rendered JSX) answers everything at photos.ynarwal.com, with smart placement (`wrangler.jsonc`, `src/index.ts`).
- Storage is one D1 (SQLite) database `DB` with 44 add-only migrations, and one R2 bucket `PHOTOS` with every key under `events/<id>/` (`src/env.d.ts`).
- One cron trigger, `0 3 * * *`, runs the expiry feature's nightly jobs: deletion, warnings, digests, recaps and host summaries (`wrangler.jsonc`, `src/features/expiry/index.ts:15`).
- Two outside services: Resend for email (9 call sites) and Stripe hosted Checkout plus a signed webhook. Allowed hosts are pinned in `test/guards.test.ts:8`.
- Browser code is bundled by `scripts/build-client.ts` into hashed scripts served from the Worker. A service worker shows the offline page, and IndexedDB keeps unsent photos on the guest's phone.
- Observability is Workers Logs at 100% sampling. The app itself logs one line, for 500s (`src/index.ts:108`).
- CI (`.github/workflows/ci.yml`) runs typecheck and unit tests inside workerd, then Playwright e2e against `wrangler dev` in 8 shards. On `main` it applies D1 migrations, deploys, checks `/health`, and rolls code back if the check fails.
- The factory (builder, fixer, reviewer and planner agents in Actions) opens and auto-merges pull requests once `guard`, `test`, `e2e` and `factory/review` pass. No person approves.
- Size: about 16k lines in 178 files under `src/`, 205 files in `test/`, 139 in `e2e/`.

## 3. Module map

Intended direction: entry, then registry, then features, then core, then the platform. Page features (the guest page and host pages) receive other features through hooks that `src/index.ts` collects and puts on `c.var`. Capability features (photos, plans, expiry) sit below them and should never import a page feature. Dashed edges are hook wiring, not imports. Labelled edges are the ones that go against that direction.

```mermaid
flowchart TD
  entry["Worker entry<br/>src/index.ts"]
  registry["Registry<br/>src/features/index.ts"]
  sitePages["Site pages<br/>src/pages/"]
  guestPage["Guest page<br/>event-page, demo"]
  hostPages["Host pages<br/>host-event-page, host-home"]
  photos["Photos<br/>photo-files, photo-actions, photo-review"]
  plans["Plans and payments<br/>plans"]
  expiry["Lifetime and nightly jobs<br/>expiry"]
  others["Other features<br/>auth, guestbook, challenges, reveal, logo, wrapper,<br/>messages, invites, print-kit, slideshow, stats"]
  core["Core<br/>src/core/"]
  browser["Browser code<br/>src/client/, features/*/client/"]
  platform["D1, R2, Resend, Stripe"]

  entry --> registry
  entry --> sitePages
  registry --> guestPage & hostPages & photos & plans & expiry & others
  entry -. "collects hooks, hands parts to pages" .-> guestPage
  entry -.-> hostPages
  entry -. "serves bundles" .-> browser
  guestPage & hostPages & photos & plans & expiry & others & sitePages --> core
  photos --> plans
  others --> plans
  guestPage --> others
  hostPages --> others
  hostPages --> expiry
  photos -- "wrong way: limits" --> guestPage
  hostPages -- "direct import, not a part" --> plans
  hostPages -- "direct import, not a part" --> photos
  guestPage -- "direct import, not a part" --> expiry
  core & photos & plans & expiry & others --> platform
```

None of these break a rule in `test/architecture.test.ts`, since every cross-feature import goes through an `index.ts`. They are semantic problems:

- `photo-files` and `photo-actions` import their own limits from the guest page: `PHOTO_MAX_BYTES` and `SELECTION_MAX` (`photo-files/upload.ts:1`, `photo-files/routes.ts:10`), and `COMMENT_MAX` (`photo-actions/routes.ts:8`).
- `host-event-page` renders plans' upgrade card and sheet and photo-review's cards directly (`host-event-page/views.tsx:11,16,192-198`). Its own D1 batch also reads photo-review's data (`host-event-page/queries.ts:2`).
- `event-page` renders expiry's sheet directly (`event-page/sheets.tsx:2,67`).
- Face opt-ins ("photos I'm in") have no feature folder. They live in `event-page/queries.ts:97,155-161` and `host-event-page/settings.tsx:138,194`.
- `src/index.ts:29-30` re-exports expiry's jobs and views so that 26 test files can import them from `../src`. The entry module doubles as a test surface.

A new import rule isn't worth adding: `demo` legitimately builds on `event-page`, and the rule set allows no exceptions. Moving the limits (B11) removes the wrong-way edge instead.

## 4. Findings

| ID | Lens | Title | Severity | Effort | Confidence | Evidence | Why it matters |
|---|---|---|---|---|---|---|---|
| F1 | 4 Failure | Nightly jobs run as one unguarded chain | High | S | Confirmed (chain), Likely (repeats nightly) | `src/index.ts:148-157`, `expiry/index.ts:15-20`, `expiry/jobs.ts:141-151` | One event whose R2 delete, D1 batch or email fetch throws stops expiry deletion and every warning, digest, recap and summary after it. The same event comes first again the next night. Only the runtime's exception record shows it, and nobody is alerted. |
| F2 | 2, 3 | Photo visibility rule hand-written in about 10 SQL strings, in two shapes | High | M | Confirmed (copies), Unverified (whether the shapes differ on purpose) | `event-page/queries.ts:15,100,111,137`, `photo-files/queries.ts:46`, `slideshow/queries.ts:15`, `challenges/queries.ts:9`, `reveal/queries.ts:10`, `expiry/queries.ts:67,94`; only `REVEALED_SQL` is shared (`src/core/reveal.ts:8`) | PRODUCT.md says the grid, slideshow, zip and every photo URL follow one rule. The grid shows a guest's own photo awaiting approval (`(approved AND NOT held AND sees) OR own`), while the zip and slideshow require approval even for your own (`approved AND ((sees AND NOT held) OR own)`). Each new surface copies one of these by hand, and a wrong copy leaks photos. |
| F3 | 3, 8 | Event deletion uses hand-kept table lists with no completeness check | High | S | Confirmed (no guard; no gap today) | `expiry/queries.ts:19,141-148`, `photo-actions/queries.ts:126-132`, `test/expiry.test.ts:69-86` checks only `events` and `photos` | All 10 `event_id` tables and 4 `photo_id` tables are covered today. A feature table added later and missed from the list keeps guests' data after "deleted for good", and the factory adds tables with no human review. |
| F4 | 4 | Limit emails are claimed before sending, and a failed send is dropped | Medium | S | Confirmed | `plans/queries.ts:48-55` (claim by `UPDATE ... RETURNING`), `plans/limits.ts:80-90` (`.catch(() => null)`) | If Resend fails when guest 11 joins, the host never gets the "photos are being held" email, which is what drives upgrades. Nothing logs the failure. |
| F5 | 2 | Email sending copied at 9 call sites with 4 failure policies, no timeout and no log | Medium | S | Confirmed | `expiry/jobs.ts:28,57,89,119`, `plans/limits.ts:85`, `auth/routes.ts:51`, `invites/routes.ts:45`, `host-event-page/routes.ts:168`; no `AbortSignal` in server code | Each new email adds a copy of the transport (email kinds times transport concerns). A hanging Resend call holds the request or the nightly job open. |
| F6 | 5 Perf | Every guest upload runs two extra D1 batches to try limit-email claims | Medium | S | Confirmed | `plans/limits.ts:8-10`, `plans/queries.ts:11-21,48-55`, called before the photo is stored at `photo-files/upload.ts:65` | Upload is the busiest write path, on venue wifi. The claims can only match when the guest count changes, which happens once per guest. No test counts upload round trips. |
| F7 | 5, 4 | Server code logs only 500s | Medium | S | Confirmed | `src/index.ts:105-109` is the only server `console` call; silent failures at `plans/routes.ts:34-40` and `plans/routes.ts:88-95` | Workers Logs gives each request's duration and status. Failed emails, failed checkouts, ignored webhooks and nightly results leave no trace. |
| F8 | 7 Release | Post-deploy check never writes; the upload smoke script runs only by hand | Medium | S | Confirmed | `ci.yml:192-204`, `scripts/smoke.ts`, `README.md:17-21`; no workflow runs `npm run smoke` | A deploy that breaks uploads or R2 writes on production passes `/health` and stays live until a guest notices. The six-hourly e2e run tests a local copy, not production. |
| F9 | 4 | Announcement reactions run inline, so a failure turns a saved guestbook note into a 500 | Low | S | Likely | `src/index.ts:117-122`, `guestbook/routes.ts:45-46,60-62` | The note is saved, then the plans reaction runs D1 claims. If those throw, the guest sees an error and a retry stores the note twice. Client retry behaviour was not checked. |
| F10 | 1, 8 | Page-parts migration half done; face opt-ins have no feature | Low | M | Confirmed | `host-event-page/views.tsx:11,16,192-198`, `host-event-page/queries.ts:2`, `event-page/sheets.tsx:2,67`, `event-page/queries.ts:97,155-161` | Commits #1297 to #1299 moved most parts. Until the rest move, host-event-page is a hub that changes with every feature. (The stats card is a documented exception and is not counted.) |
| F11 | 1 | Photo features take their own limits from the guest page | Low | S | Confirmed | `photo-files/upload.ts:1`, `photo-files/routes.ts:10`, `photo-actions/routes.ts:8` | Server rules depend on a page feature's views, the reverse of the intended direction. |
| F12 | 3 | Unsent-photo store on phones saves an in-memory type with no version | Low | S | Confirmed | `event-page/client/dom/unsent-store.ts:3,13`, `event-page/client/_prepare.ts:5`, `event-page/client/upload.ts:365-371` | `Prepared` gained width and height in #990, so older saved entries come back without them. The server parses width (`photo-files/upload.ts:40`), so today the only cost is a missing size. |
| F13 | 3, 4 | Payments leave no record in D1 | Low | M | Likely | `plans/routes.ts:15-41,88-95`, `plans/queries.ts:61-70` | A host with two Checkout tabs open (say 50 guests, then 25) is charged for both. The second webhook is ignored with a 204, and the app keeps no trace of it. |
| F14 | 7 | Third-party action pinned to a moving tag | Low | S | Confirmed | 5 uses of `anthropics/claude-code-action@v1` in `.github/workflows/` | These jobs hold the factory App's token, which can push to workflows. The deploy job uses only `actions/*`. |
| F15 | 5 | Pre-reveal photo count read twice per guest page load | Low | S | Confirmed | `event-page/queries.ts:108`, `reveal/queries.ts:10` | The same COUNT runs twice in one batch. The cost is small and the choice is documented in `docs/architecture.md`, so no PR is proposed. |
| F16 | 8 | Warning columns named for the wrong days | Low | S | Confirmed | `expiry/queries.ts:7`, `test/expiry.test.ts:88` | `warned_60_at` and `warned_80_at` hold the 30-day and 10-day warnings. Add-only migrations forbid RENAME, so the names stay. No PR proposed. |

Checked and found sound:

- The Stripe webhook verifies the signature and refuses when the secret is unset (`plans/routes.ts:53`). It only moves a plan up, so repeated deliveries are harmless (`plans/queries.ts:61-70`).
- Digests and recaps respect the reveal (`expiry/queries.ts:57,85`).
- Indexes match the main access patterns, and `share_token` is unique.
- Round-trip tests exist for the guest page, the host page parts and thumbnails.
- Of the 34 commits whose message mentions fix, bug, broken or regress, the 6 that change no test are all workflow or factory changes, not app fixes.
- The deploy is one pipeline for normal releases and hotfixes, built from the lockfile with `npm ci`, with automatic code rollback.

## 5. Backlog

Ordered by priority. Each item is one pull request of roughly 300 changed lines or fewer. Items marked "needs owner" touch something `guard.yml` refuses from the factory.

**B1. Isolate and log each nightly job and item** (F1, F7)
- Change: in `src/index.ts`, `scheduled` awaits the chain rather than only handing it to `waitUntil`. `runFeatureJobs` runs each feature's job even when an earlier one failed, then throws one error naming the failed jobs. In `expiry/index.ts` the four steps get the same treatment. Inside each loop in `expiry/jobs.ts`, an item that throws is logged and skipped, and the job throws at the end if any item failed. Logs carry the job name and error message, with no ids, tokens or emails, matching the rule at `src/index.ts:90`. Update the "as one chain" sentence in `docs/architecture.md`.
- Acceptance: with `PHOTOS.delete` throwing for the first expired event, the second expired event is still deleted and due digests are still sent, and the nightly run still ends in an error.
- Tests: new `test/nightly-isolation.test.ts` that passes a wrapped `env` to the jobs and to `scheduled`. `test/expiry.test.ts` stays unchanged.
- Risk and rollback: emails can go out on a night when deletion failed. They are independent, so that's fine. Revert the PR to roll back. Whether awaiting in `scheduled` marks the cron run as failed in Cloudflare is Likely, not verified.
- Breaking change: no.

**B2. Check the deletion lists against the schema** (F3)
- Change: move the `photo_id` child tables into one exported list, used by both `expiry/queries.ts:141-145` and `photo-actions/queries.ts:126-131`. Export `EVENT_TABLES`.
- Acceptance: a migration that adds a table with an `event_id` or `photo_id` column fails `npm test`, with a message naming the table, until the table is in a list.
- Tests: new `test/deletion-covers-every-table.test.ts` reads `sqlite_master` and `pragma_table_info` and compares them with the two lists. If a future table must be kept on purpose (see question 3), it goes in an explicit "kept" list in the same test.
- Risk and rollback: test-only behaviour, plus a constant moved. Revert to roll back.
- Breaking change: no.

**B3. Pin the photo visibility rule on every surface** (F2)
- Change: tests only. Build one fixture event before its reveal, with photos from another guest (approved, held, pending) and from the viewer (approved, pending). Ask each surface what the viewer sees: the grid, the slideshow feed, the zip list, a thumbnail URL, challenge counts and the guest-page counts.
- Acceptance: the test passes on `main` today and names the grid-versus-zip difference in a test title, so the owner can decide on it (question 1).
- Tests: new `test/visibility-every-surface.test.ts`.
- Risk and rollback: none in production.
- Breaking change: no.

**B4. One `sendEmail` with a timeout and a log line** (F5, F7)
- Change: add `sendEmail(env, kind, message)` to `src/core/email.ts`. It posts to Resend with `AbortSignal.timeout`, logs the kind and HTTP status on failure (never the address), and returns whether it was sent. Replace the 9 call sites. Each caller keeps its own policy (retry tomorrow, 502, or carry on), since those differ on purpose.
- Acceptance: `grep -rn api.resend.com src` matches only `src/core/email.ts`. All existing email tests pass unchanged. The allowed-host list in `test/guards.test.ts` needs no edit.
- Tests: a unit test where a stubbed Resend never answers and `sendEmail` returns false within the timeout, plus one for the log line.
- Risk and rollback: a timeout that is too short drops real sends, so start at 10 seconds. Revert to roll back.
- Breaking change: no.

**B5. Re-arm a limit email when its send fails** (F4)
- Change: in `plans/limits.ts`, when `sendEmail` (B4) fails, clear the column that was claimed, or restore `tier_limit_emailed_plan`, so the next guest's contribution tries again.
- Acceptance: with Resend failing once, the 11th guest's upload leaves `past_limit_emailed_at` NULL, and the next contribution sends the email.
- Tests: add to the existing limit email tests, using the same fetch stub.
- Risk and rollback: two guests arriving together after a failure could both re-claim. The claim is still one atomic UPDATE, so only one wins. Revert to roll back.
- Breaking change: no.

**B6. Lock upload round trips, then drop the wasted claims** (F6)
- Change: first add `test/upload-round-trips.test.ts`, counting D1 round trips for a guest's first and second photo the way `test/thumbnail-round-trips.test.ts` does. Then, in `plans`, run the limit-email claims only when `countGuest` inserted a row (its batch result's `meta.changes`), and merge the two claim batches into one.
- Acceptance: a guest's second photo makes two fewer round trips than before. All limit email tests pass unchanged.
- Tests: the new round-trip test, committed first with today's counts.
- Risk and rollback: after an upgrade to a tier already below the guest count, the tier email would wait for the next new guest. Check that `upgradeOffers` can't offer such a tier. Revert to roll back.
- Breaking change: no.

**B7. Move the photo visibility rule into one core fragment** (F2). Blocked on question 1.
- Change: add a pure SQL fragment builder beside `REVEALED_SQL` in `src/core/reveal.ts`. It takes the placeholder names for "sees everyone" and the guest id, and returns one shape, or two named shapes if the owner keeps the difference. First PR: the grid, slideshow and zip. Follow-up PRs: challenges, reveal, stats and expiry, one or two per PR.
- Acceptance: B3's test passes unchanged. `grep -rn "held = 0" src/features` shrinks with each PR.
- Tests: B3, plus a unit test of the fragment.
- Risk and rollback: SQL placeholder numbering differs between queries, so a wrong index shows the wrong photos. B3 catches this. Revert per PR.
- Breaking change: no, unless the owner changes the rule. Then guests see a different set of their own pending photos.

**B8. Nightly heartbeat that the six-hourly run checks** (F1, F7)
- Change: a new migration adds `job_runs (name TEXT PRIMARY KEY, finished_at INTEGER)`. The nightly run records its finish time, and `/health` adds `nightly_finished_at`. `e2e-scheduled.yml` reads production `/health` and files a `ready` issue when the run is more than 26 hours old.
- Acceptance: a nightly run that throws leaves the time unchanged, and the scheduled workflow files "Nightly jobs have not finished since <date>".
- Tests: unit test for the recorded time and the `/health` field. Run the workflow step once by hand.
- Risk and rollback: adds one table, which is add-only and safe with running code. Remove the workflow step to silence it.
- Breaking change: no. `/health` gains a field, and CI reads only `.version`.

**B9. Run the upload smoke test after each deploy** (F8). Needs owner.
- Change: add `npm run smoke` after the existing check in the deploy job of `ci.yml`, so the existing rollback step also covers it. Add `SMOKE_EVENT_LINK` and `SMOKE_OTHER_EVENT_LINK` to the `production` environment.
- Acceptance: a deploy where uploads fail on production rolls back and the run goes red.
- Tests: run the job once against a known-good deploy.
- Risk and rollback: the smoke test writes and then deletes a photo in a hidden event. If it fails midway, a test photo stays in that event. Remove the step to roll back.
- Breaking change: no.

**B10. Run reactions and limit emails after the response** (F9, F6)
- Change: `emit` in `src/index.ts` hands each reaction to `c.executionCtx.waitUntil`, logging any failure. `photo-files/upload.ts` does the same for `emailHostAtLimits` once `countUploader` no longer sends it. Update the "reactions finish before the response" text in `docs/architecture.md`.
- Acceptance: a reaction that throws no longer fails the guestbook note or the upload.
- Tests: a guestbook test with a throwing D1 claim returns 201 and stores one note. Tests use `waitOnExecutionContext` from `cloudflare:test` to wait for the reactions.
- Risk and rollback: this changes a documented hook contract, so other features' tests may need to wait on the context. Revert to roll back.
- Breaking change: no for users. It is a contract change for features that react to announcements.

**B11. Move limits to the features that enforce them** (F11)
- Change: `PHOTO_MAX_BYTES` and `SELECTION_MAX` move to `photo-files/index.ts`, and `COMMENT_MAX` to `photo-actions/index.ts`. `event-page` and `demo` import them from there.
- Acceptance: no file outside `event-page` and `demo` imports `../event-page`. `test/architecture.test.ts` passes, with no cycle.
- Tests: existing tests cover the limits. No new behaviour.
- Risk and rollback: none. Revert to roll back.
- Breaking change: no.

**B12. Finish the host page parts migration** (F10)
- Change: one PR per feature. Plans' upgrade card and sheet become a `hostEventPage` part, adding a spot named for where it lands. Photo-review's cards and their queries move from `host-event-page/queries.ts` into photo-review's `load`. Then expiry's sheet becomes an `eventPage` part. A later PR gives face opt-ins their own feature folder.
- Acceptance: `host-event-page` no longer imports `../plans` or `../photo-review`. `test/host-event-page-parts.test.ts` round trips are unchanged. `test/hooks-docs.test.ts` passes with the new spots documented.
- Tests: existing parts and round-trip tests, plus e2e host flows.
- Risk and rollback: the order of styles in the registry decides which rule wins, so a moved card can change the look. The e2e snapshots catch it. Revert per PR.
- Breaking change: no.

**B13. Pin `claude-code-action` to a commit SHA** (F14)
- Change: replace `@v1` with a full SHA in the 5 workflow lines, keeping the version as a trailing note.
- Acceptance: `grep -rn "claude-code-action@v" .github/workflows` finds nothing.
- Tests: the next factory run succeeds.
- Risk and rollback: upgrades become manual. Revert to roll back.
- Breaking change: no.

**B14. Record each payment** (F13)
- Change: a new migration adds `payments (stripe_session_id TEXT PRIMARY KEY, event_id INTEGER, plan TEXT, amount INTEGER, applied INTEGER, created_at INTEGER)`, with no email or card data. The webhook inserts with `INSERT OR IGNORE`, sets `applied` from whether the plan moved, and logs when it did not.
- Acceptance: a second webhook for a lower tier stores a row with `applied = 0` and leaves the plan as it is.
- Tests: add to the plans webhook tests.
- Risk and rollback: this touches the Payments rules in CLAUDE.md, but the plan still changes only through the signed webhook. B2's test will ask whether payments are deleted with the event (question 3).
- Breaking change: no.

**B15. Version the unsent-photo records** (F12)
- Change: stored entries get `v: 1`. A new pure module `event-page/client/_unsent.ts` parses a stored entry and drops `prepared` when its shape doesn't match, so the photo is prepared again from the file.
- Acceptance: an entry saved without width and height is read back with `prepared` set to null.
- Tests: a unit test of `_unsent.ts`, which `pure-module-untested` requires anyway.
- Risk and rollback: old entries are prepared once more on the phone. Revert to roll back.
- Breaking change: no.

## 6. Not inspected, and questions for a human

Not inspected:

- The e2e specs, beyond their names.
- Most of the large browser files (`guest.ts`, `viewer.ts`, `upload.ts`). Only the unsent-store path was read.
- The style files and `DESIGN.md`.
- The builder, fixer, planner, reviewer and guard workflows in detail. Only the CI deploy job and the action pins were read.
- The sign-in flow, sign-in and password rate limits, invites, and the contents of `test/access.test.ts`.
- Zip streaming (`src/core/zip.ts`) under a large event.
- Production itself: logs, D1 size, traffic, the Cloudflare plan and its limits, and cost.
- Open GitHub issues and pull requests. They were not queried, because the audit avoids outside services.
- Only `vitest run` was timed (35 s, 200 files). The extra scripts in `npm test` were not.

Questions:

1. Is the difference in F2 intended? Today the grid shows a guest's own photo waiting for approval, but the zip and slideshow leave it out (`event-page/queries.ts:15` against `photo-files/queries.ts:46`). B7 needs the answer.
2. Which Cloudflare plan is the account on, and what subrequest limit applies to one cron run? Each email costs about three subrequests, so a busy night could reach the limit and trip F1.
3. Should payment records outlive their event, for accounting, or be deleted with it, for privacy? B2 and B14 both depend on it.
4. Who hears about a production problem between the six-hourly e2e runs? Today nothing alerts anyone (F7, B8).
5. Are the single points acceptable at this scale: one D1 database, one bucket, one email provider, and a factory that runs on one person's Claude subscription?
6. Does the guest page retry a guestbook note after a 500? That decides whether F9 can cause duplicates.
