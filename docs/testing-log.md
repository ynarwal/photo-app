# Testing log

This is a running log of the work to make the tests catch about twice as much and finish 30% sooner. Newest entries go last.

## Targets

- **Speed:** the median time for CI on a pull request that runs the whole suite. It was about 350 seconds on 24 December 2026, so the target is 245 seconds or less. `npm test` on a runner averaged 95 seconds, so its target is 67.
- **Strength:** the amount of code checked by mutation testing, which breaks the code on purpose and sees whether a test notices. It covered 14 entries in `stryker.config.json` at the start, so the target is twice the mutants, with the pass mark still at 80%.
- **No compromise:** no test, assertion or retry is dropped or loosened, and no runners are added.

## Log

### 24 December 2026: share the end-to-end specs out by time

CI dealt the specs to its ten runners in alphabetical turn. Going by the median times from eight scheduled runs, that gave the busiest runner 188 seconds of tests and the quietest 130. `scripts/e2e-part.ts` now goes by recorded times, which gives every runner 156 to 161 seconds.

The expected saving is about 30 seconds of the 105 needed. It is a prediction until CI runs it.

### 24 December 2026: load the migrations as one file

Every runner applied the 71 migrations one at a time through `wrangler d1 migrations apply`. That took 18 seconds in CI's container. Running the same SQL as one file takes under one second. The schema comes out the same, and the only row that differs holds the time the migration ran. A broken migration still stops the run. The unit tests still apply the migrations one by one, so that path stays tested.

The expected saving is about 17 seconds on every end-to-end job. The local Docker run now uses the balanced split too.

### Found so far, not done yet

- The scheduled run still splits by Playwright's own `--shard`, which gave its slowest runner up to 386 seconds of tests.
- Clearing and migrating the database for each test file is 29% of the unit test time.
- A mutation run takes about 71 minutes of its 180-minute limit, so doubling what it covers needs it to get faster too.
