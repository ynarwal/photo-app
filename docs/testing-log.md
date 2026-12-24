# Testing log

This is a running log of the work to make the tests catch about twice as much and finish 30% sooner. Newest entries go last.

## Targets

- **Speed:** the median time for CI on a pull request that runs the whole suite. It was about 350 seconds on 24 December 2026, so the target is 245 seconds or less. `npm test` on a runner averaged 95 seconds, so its target is 67.
- **Strength:** the amount of code checked by mutation testing, which breaks the code on purpose and sees whether a test notices. At the start it made 1,417 small breaks across 14 files, and tests caught 91% of the ones it scored. The target is 2,834 or more, with at least 91% caught. The weakest file was `src/features/expiry/jobs.ts`, which deletes expired events: 38 breaks there went unnoticed, so it comes first.
- **No compromise:** no test, assertion or retry is dropped or loosened, and no runners are added.

## Log

### 24 December 2026: share the end-to-end specs out by time

CI dealt the specs to its ten runners in alphabetical turn. Going by the median times from eight scheduled runs, that gave the busiest runner 188 seconds of tests and the quietest 130. `scripts/e2e-part.ts` now goes by recorded times, which gives every runner 156 to 161 seconds.

The expected saving is about 30 seconds of the 105 needed. It is a prediction until CI runs it.

### 24 December 2026: load the migrations as one file

Every runner applied the 71 migrations one at a time through `wrangler d1 migrations apply`. That took 18 seconds in CI's container. Running the same SQL as one file takes under one second. The schema comes out the same, and the only row that differs holds the time the migration ran. A broken migration still stops the run. The unit tests still apply the migrations one by one, so that path stays tested.

The expected saving is about 17 seconds on every end-to-end job. The local Docker run now uses the balanced split too.

The whole end-to-end suite then passed in CI's container, all ten parts. Three iPhone tests needed their retry with five parts running at once. Run alone, with no retries, those specs passed 40 times out of 40, so the cause was load on the laptop.

### 24 December 2026: check every word of the nightly emails

A host could have been sent a deletion warning with no text on its button, or a summary with the wrong count of photos waiting, and no test would have failed. `test/nightly-emails.test.ts` now checks the full text of all four nightly emails and what the log says when one can't be sent. The mutation score of `src/features/expiry/jobs.ts` went from 78% to at least 92%.

### 24 December 2026: stop waiting out real timers in browser tests

Seven tests in six specs waited in real time for something the page's clock can skip. One always lost 15 seconds on a request that could never be sent, because the test had taken over the page's clock. The others waited for an 8-second message to go away, or for a 10-second limit. They now move the page's clock forward and keep the same limits. Together they went from about 70 seconds to 5, and passed three times each with no retries.

### 24 December 2026: cover payments, photo storage and photo actions

None of this code was in the mutation run. 105 new tests cover the gaps it showed: what Stripe is told, who is refused and why, limits at the exact edge, uploads that arrive half-finished, and what happens when storage or the database fails. The share of breaks caught:

- photo actions: routes 86% to 97%, queries stayed at 98%
- plans: routes 91% to 99%, queries 85% to 90%, pack refunds 81% to 87%
- photo files: routes 89% to 90%, queries 83% to 90%

Seven files joined `stryker.config.json`, which takes the run from 1,417 breaks to 2,955. Adding up the separate runs, tests catch 2,567 of the 2,749 scored breaks, or 93%. At the start they caught 1,181 of 1,293. The combined nightly run has not run on CI yet. The nightly run is split over two runners, because one would have needed about 150 of its 180 minutes.

Two small files stay out, because most of what is left in them is type checks on database columns that no user could notice: `clips/queries.ts` (74%) and `photo-limit/queries.ts` (71%). Their new tests still run.

### 24 December 2026: keep a photo zoomed when it is double-tapped as the viewer opens

An iPhone test that sometimes needed its retry had found a real bug. A photo double-tapped before the viewer was first drawn zoomed in, then snapped back out a moment later. The viewer resets the zoom when its width changes, so that turning the phone fits the photo again, and it took its own opening for a turn. It now notes the width when a finger goes down.

On a starved container the test failed 12 times out of 90 before the fix, and passed 80 times out of 80 after it. Two new tests in `e2e/viewer-zoom.spec.ts` replay the exact order of events. Two earlier fixes, sending both taps together and ignoring the first change of width, did not stop the failures.

### 24 December 2026: run two browser tests at once on each runner

Each runner now runs two spec files at a time, each with its own server and database. The assistant, Safari and direct-storage servers are shared by both. Every query the tests make there is tied to their own event, photo or session, so they can overlap. On four of a laptop's processors, one part of the suite went from 145 seconds to 98 with nothing else changed. On two and a half it went from 162 to 135, a smaller gain. The whole suite was then run in CI's container with no retries: all 1,217 tests passed, and the ten parts took 80 to 110 seconds each. Memory peaked at 7.6 GB, and a CI runner has 16. Three at once overloaded a runner on 11 December, so this stays at two.

The local Docker run keeps to one test at a time in each container, because it runs several containers side by side.

A CI runner has four processors, but they are probably slower than a laptop's. The estimate for a full CI run is 210 to 250 seconds, so the 245-second target could be narrowly missed. The median of several CI runs will settle it.

The first CI run was faster but failed one Firefox test twice, with an `InvalidStateError`. Every page asks the browser to register the offline worker once it has loaded, and Firefox refuses while the page is being left. Nothing in the app handled that. `src/client/offline.ts` now ignores that one error and still reports any other. The next page asks again, so guests lose nothing. The natural failure never came back on a laptop, so the cause was found by elimination, then confirmed by making the call run as the page is left. That gives the same error every time without the fix, and is now a test in `e2e/computer-firefox-back.spec.ts`. If the error returns on CI, look again.

### Found so far, not done yet


- The scheduled run still splits by Playwright's own `--shard`, which gave its slowest runner up to 386 seconds of tests.
- Clearing and migrating the database for each test file is 29% of the unit test time.
