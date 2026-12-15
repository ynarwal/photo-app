# The factory

The factory is a set of GitHub Actions workflows that build, test, ship and watch this app with little help from a person. `PRODUCT.md` tells it what to build. This file explains how it works, stage by stage, and what went wrong while building it.

To stop every agent at once, set the repository variable `FACTORY_ENABLED` to `false`.

## Stage 1: the plain pipeline

No agents yet. Every pull request runs the type check and the tests. Every push to `main` runs them again and, if they pass, deploys the Worker to https://photos.ynarwal.com with `wrangler deploy`. See `.github/workflows/ci.yml`.

The deploy needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token made from the "Edit Cloudflare Workers" template, with the ynarwal.com zone) and `CLOUDFLARE_ACCOUNT_ID`.

## Stage 2: builder and reviewer

The agents act as their own GitHub App, not as the built-in `GITHUB_TOKEN`. That matters for two reasons. GitHub doesn't let `GITHUB_TOKEN` trigger other workflows, so pull requests opened with it would never run CI or the reviewer. The App may change workflows. The deploy token lives in a `production` environment that only `main` can use, so a workflow run from a factory branch can't deploy or reach the production database.

The builder (`.github/workflows/builder.yml`) takes the oldest open issue labelled `ready`, preferring any that is also labelled `e2e-failure` so a broken flow on production jumps the queue, but only when no pull request labelled `factory` is open, so there is one change in flight at a time. It runs on a label change, when a pull request closes, hourly, and by hand. It swaps the issue's label to `in-progress`, asks Claude to implement it on a `factory/issue-N` branch, and opens the pull request from Claude's summary. The body ends with `Closes #N`, or `Part of #N` when Claude says the issue needs more pull requests, so a slice doesn't close a multi-part issue. If Claude can't finish, the issue gets `needs-human` and a comment saying why.

The reviewer (`.github/workflows/reviewer.yml`) runs on pull requests opened by the bot or the owner. It comments with its findings and sets a commit status called `factory/review`. It also reruns when the title or body is edited, since a fix to the description alone pushes no commit. All the agents run on Opus. It can't approve, because GitHub doesn't let a pull request's author approve it, and the builder and reviewer share the bot's identity.

Agents only follow the owner and the bot. Only people with write access can apply labels, the builder reads an issue's title and body but not its comments, and pull requests from forks are skipped.

Setup it needs: repository variables `FACTORY_ENABLED` (`true` to run), `FACTORY_APP_CLIENT_ID` and `FACTORY_BOT` (the App's bot login), and secrets `FACTORY_APP_PRIVATE_KEY` and `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`). Factory runs count against the owner's Claude subscription limits.

## Stage 3: the full gate and auto-merge

A pull request now merges by itself when four checks pass: `guard` (owner-only files untouched), `test` (type check, unit tests and the guards below), `e2e` and `factory/review` (the reviewer found nothing wrong). Branch protection on `main` makes those four required, and the reviewer turns on GitHub's auto-merge once its status is green. No person approves anything.

Instead of an owner sign-off, the things that used to need one are checked on every pull request. `test/access.test.ts` calls every route as a stranger, as a guest of another event and as another host, and checks each is refused and nothing changed. It also reads `src/index.ts` and fails if a route exists that it doesn't cover. `test/guards.test.ts` fails on a new binding, on a call to a new outside host, and on a migration that drops, deletes or rewrites data. `.github/workflows/guard.yml` runs on `workflow_run` when CI starts on a pull request, so GitHub runs the copy on `main` and a pull request can't edit the check that judges it. (`pull_request_target` would do the same, but GitHub blocks it on public repositories by default.) It posts a check run called `guard` on the pull request's commit. The check fails if a migration already on `main` changes. For a pull request not opened by the owner, it also fails when an owner-only file changes (the list is under "Steering" in `CLAUDE.md`), or when a workflow line mentions the `production` environment, the Cloudflare secrets, or permission to post checks or statuses. Everything else, including the other workflows, is the factory's to change. The reviewer fails anything that breaks the "Risky changes" rules in `CLAUDE.md`, including deleting or weakening a test. To widen a guard, the owner edits the test directly.

The e2e tests run on a local copy of the Worker, D1 and R2 rather than a preview deploy. A preview would need the Cloudflare token inside pull request jobs that run the bot's code, and that token can deploy production.

After each deploy, CI checks `/health`, `/login` and that an unknown event link returns 404, which queries the production database. If that still fails after a minute, it runs `wrangler rollback` to the previous version and the run goes red. Rollback restores code only. Migrations stay applied, which is why a migration must work with the code that is already running.

## Stage 4: fixer and planner

The line now feeds and repairs itself. A person is needed only for anything labelled `needs-human`.

The fixer (`.github/workflows/fixer.yml`) runs whenever CI or the reviewer finishes on a `factory/issue-N` pull request. It waits until `test`, `e2e` and `factory/review` have all finished on the latest commit, and acts only if one of them failed. The workflow, not Claude, gathers the failed CI log and the reviewer's last comment into a file, so the fixer never reads comments from strangers on this public repo. It pushes a fix to the same branch, which reruns every check. When the problem is only the pull request description, it may edit the body (and nothing else about the pull request), which reruns the reviewer. Each attempt leaves a comment with a hidden marker naming the commit, so a commit is never fixed twice and attempts can be counted. After three, it labels the pull request `needs-human` and assigns the owner. The builder waits behind that pull request on purpose: one change in flight at a time. A reviewer that "did not report back" is treated as a broken run, not broken code, so the fixer leaves it alone. To rerun the fixer by hand: `gh workflow run fixer.yml -f pr=27`.

The builder now retries. If a build fails, it deletes the half-built branch and puts the issue back in `ready`, which starts the next try straight away. The third failure labels the issue `needs-human`. A hiccup such as hitting the subscription's usage limit can use up all three tries in a row.

The full e2e suite (Playwright against a local `wrangler dev`) no longer runs on every pull request, because running them in the builder, the fixer and CI made each change slow. The `e2e` job in `ci.yml` runs only `e2e/privacy.spec.ts`, so the check that one event's link never shows another still blocks a merge. `.github/workflows/e2e-scheduled.yml` runs the full suite on `main` every six hours and by hand with `gh workflow run e2e-scheduled.yml`. A test that fails twice in a row (with one retry) gets an issue titled "Fix failing e2e test: <spec> › <test>", labelled `ready` and `e2e-failure`, with the error and a link to the run's traces. It files one for every failing test and skips a title that's already open. The builder doesn't run e2e, except on those issues, where it installs Chromium and reruns only the failing specs. The fixer never runs them. A broken flow can now reach production for up to six hours before an issue is filed. Playwright runs one spec file at a time. `e2e/worker.ts` can give each worker its own `wrangler dev` and local database, but three workers overloaded the CI runner and made tests flaky, so `WORKERS` in `playwright.config.ts` is 1.

`.github/workflows/mutation-scheduled.yml` runs `npm run mutate` on `main` once a day, and by hand with `gh workflow run mutation-scheduled.yml`. When the mutation score falls under the 80% break threshold, it files a `ready` issue titled "Raise the mutation score of <file>" for each file under 80%, with the file's score, its surviving mutants and a link to the run's HTML report. It skips a title that is already open.

The planner (`.github/workflows/planner.yml`) runs every two hours at 23 minutes past, and by hand with `gh workflow run planner.yml`. When fewer than three issues are `ready` or `in-progress`, it asks Claude for enough new issues to bring the queue back to five, taken from `PRODUCT.md` in order. Claude only reads; the workflow files the issues. It drops any issue whose quoted line isn't really in `PRODUCT.md` and any title that matches an open issue. It sees only issues written by the owner or the bot.

For an issue that changes what guests or hosts see, the builder uses the impeccable design skill, committed in `.claude/skills/impeccable`. Its launcher downloads a small binary from impeccable's GitHub releases on first use in each run. Nobody can answer its questions during a run, so the builder picks the sensible default and says what it picked in the pull request body. The fixer and reviewer don't use it.

Branch protection ties each required check to the app that reports it. `factory/review` belongs to the factory App, so a status from GitHub Actions' own token doesn't count.
