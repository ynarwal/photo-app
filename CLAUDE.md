# Rules for agents working on this repo

`PRODUCT.md` says what to build and wins over everything else. `docs/factory.md` says how the factory works.

## Making a change

- Do one issue per pull request, and keep it small. If an issue is too big, do the first useful slice and say what is left.
- Before committing, run `npm run typecheck` and `npm test`. Both must pass.
- Every change in behaviour comes with a test that would fail without it.
- You may change any workflow in `.github/workflows/`, including the ones that judge pull requests (`guard.yml`, `ci.yml` and `reviewer.yml`). Never give a workflow the `production` environment or the Cloudflare secrets.
- Don't add a paid service or anything with a running cost. There are two exceptions. Stripe, for hosts paying for an event, charges per payment, with no monthly fee. Workers AI has two uses. Checking new photos on paid events whose host turned it on costs about $3.50 per 10,000 photos. The host assistant (`docs/host-agent.md`) is capped at 90 model calls a day for the whole site, at most about 10 cents.

## Reading and writing big files

Read only what the task needs. To find where something lives, start with `docs/map.md`: one line per source file saying what it is for. Add, rename or remove its lines along with the files; a test checks it. These files are too long to read whole: `src/pages/styles.ts`, `src/features/event-page/styles.ts`, `src/features/event-page/client/guest.ts` and `src/features/event-page/client/viewer.ts`. The same goes for any file over about 500 lines. Find the spot with `grep -n`, then read at most 80 lines around it.

Fonts and images are real files in `public/fonts/` and `images/`, imported as binary modules. Files in `public/` are served by Cloudflare from near the visitor, without running the Worker, so they suit fonts, browser scripts and big files like the face models, and nothing private may go there. The build writes the browser scripts to `public/assets/`. The Worker's own routes for fonts and scripts answer only when no file matches, as in the unit tests. `test/file-length.test.ts` fails on one pasted into source.

Read `DESIGN.md` one section at a time. Get the outline with `grep -n '^#' DESIGN.md`, then read the section you need with `sed -n`. The front matter above the first heading holds the colour, type and spacing tokens. `PRODUCT.md` is short enough to read whole.

Hand large writes to a subagent. That covers changes across several files, scripts that file issues, mockups and rewrites of whole files. Ask it for a short report of what changed and how it was tested, not the code itself. For small changes, use `Edit` rather than a script that rewrites the file.

## Storage and tests

The Worker has three bindings, typed in `src/env.d.ts`: `DB` is a D1 (SQLite) database, `PHOTOS` is an R2 bucket for photo files and `AI` is Workers AI, which has no local version. Tests never call the real model: unit tests pass in a fake `AI`, and the end-to-end server runs with `--local`.

Schema changes are new numbered SQL files in `migrations/`, made with `npx wrangler d1 migrations create photo-app <name>`. Never edit a migration that is already on main. Deploys apply new migrations before the new code goes live, so a migration must work with the code that is running now.

Tests run inside the Workers runtime against a local D1 and R2, with all migrations applied. Test files share a worker, and `test/apply-migrations.ts` gives each one a new database and an empty bucket, so a file must not count on state another file left. Call the Worker with `exports.default.fetch(...)` from `cloudflare:workers`, and reach the bindings with `env` from `cloudflare:test`. See `test/` for examples.

End-to-end tests in `e2e/` drive a phone-sized Chromium against `wrangler dev` with Playwright. They run on CI, and on the owner's laptop only inside Docker with `node scripts/e2e-in-docker.ts`. The upload and download steps in `e2e/photo-journey.ts`, `e2e/photo-batches.ts` and `e2e/photo-formats.ts` also run in Safari's engine and Firefox, with short spec files for each phone (`e2e/phone-*.spec.ts`) and computer (`e2e/computer-*.spec.ts`). The photos in `e2e/photos/` are the same four coloured squares in each format, so a test can tell when one comes out sideways or blank. The videos in `e2e/clips/` are the same squares, made by `e2e/clips/make-clips.sh`. A pull request that changes `src/`, `fonts/`, `images/`, `public/`, `e2e/`, `migrations/`, `playwright.config.ts`, `package-lock.json`, `wrangler.jsonc`, `.github/workflows/ci.yml` or `.github/workflows/e2e-scheduled.yml` runs the whole suite split across ten runners; any other pull request runs only `e2e/privacy.spec.ts`. A draft runs no e2e tests, and its `e2e` check fails until it is marked ready for review. A pull request that adds or changes a spec also runs those specs against `main`'s code, and fails if they all pass there. `.github/workflows/e2e-scheduled.yml` runs the full suite on `main` every six hours, files a `ready` issue for each failing test and closes the issue of a test that passes again. The builder and fixer never run the whole suite. When they add or change a spec, they run only those specs and then `node scripts/new-tests-fail-on-main.ts --e2e`, and their Stop hook runs both again before they finish. They also rerun the failing specs on a "Fix failing e2e test" issue or when a pull request's `e2e` check failed. A new page or flow that guests or hosts use gets an e2e test. `e2e/privacy.spec.ts` checks that one event's link never shows another event; when photos exist, extend it to photo and thumbnail URLs too. Sign hosts in by inserting a session row, as that file does. Each Playwright worker has its own server and database, so use `BASE_URL` and `runSql` from `e2e/worker.ts`, never a hard-coded port or your own `wrangler d1 execute`.

## Architecture

The code is a small core in `src/core/` and feature folders in `src/features/<name>/`. `docs/architecture.md` describes the shape and the rules `test/architecture.test.ts` checks: no import cycles, D1 and R2 only in a `queries.ts`, JSX only in a `views.tsx`, features that meet only through their `index.ts` and the registry, and `_` modules in `src/client/` that are pure and tested. Every file keeps every rule; there is no list of exceptions.

## Code style

Write code for human brains, not machines. People can hold about four things in working memory at once, so code that asks the reader to track more than that is hard to understand and maintain.

- TypeScript, strict. Keep code simple and flat: early returns, plain functions, no layers that only forward calls.
- Don't write comments that restate the code. One short line is fine for a constraint that would otherwise be lost.
- Constants are `UPPER_CASE` with no leading underscore.
- Browser code that only one feature uses lives in `src/features/<name>/client/`, and code that several features share in `src/client/`. In either folder, logic that decides something goes in a pure `_` module that a unit test imports and that uses no browser globals (`document`, `window` and the like). Helpers that touch the page go in the `dom/` folder beside it, with no `_`, and only wire that logic up.
- Parse input at the edge into precise types, and pass those types inward. Don't re-check them later.
- Pull complex conditions into named variables, so the `if` reads as a sentence:

  ```ts
  const isValid = value > LIMIT;
  const isAllowed = condition2 || condition3;
  const isSecure = condition4 && !condition5;
  if (isValid && isAllowed && isSecure) { ... }
  ```

- Prefer a few deep modules (simple interface, real work behind it) over many shallow ones. A file, function or type whose name and interface are harder to learn than its body shouldn't exist. Jumping between many small pieces to follow one flow is tiring; reading straight down is easier.
- Prefer composition over inheritance, so readers don't chase behaviour across classes.
- Stick to a small, plain subset of TypeScript. Readers shouldn't need language trivia to follow the code.
- Use self-describing values (`"pending"`, not `2`), so nobody has to memorise a lookup table.
- Don't overdo DRY. A little duplication beats a dependency or an abstraction that doesn't fit.

## Design work

For pages and components that guests or hosts see, use the impeccable skill in `.claude/skills/impeccable`. `DESIGN.md` is the owner's chosen look and wins over the current styles: anything you touch should move toward it, and never away. Never run its `init`, `update` or `design-compact`, and never let it edit `PRODUCT.md`: the owner writes that file and decides when to update the skill. When it flags something `DESIGN.md` asks for, add an exception for that file or value to `.impeccable/config.json` with the reason, and move the exception when the file moves. It may refresh `DESIGN.md` from shipped code, but it must not change the direction.

## Commits and pull requests

- Commit messages are one line, in the imperative ("Add guest upload form").
- No co-author lines, and no "Generated with" footers anywhere.
- Pull request text is short plain English: what changed, why, and how it was tested.

### Run every test before opening a pull request

This is for sessions on the owner's laptop. The builder and fixer on GitHub Actions skip it.

1. Commit, then run `npm run typecheck` and `npm test`. Both must pass.
2. If the change touches anything that makes a pull request run the whole end-to-end suite (see "Storage and tests"), run `node scripts/e2e-in-docker.ts` in the background. It runs the suite in the container CI uses, never directly on the Mac, as many parts at a time as Docker's memory allows. While you work, name only the specs you need: `node scripts/e2e-in-docker.ts e2e/viewer.spec.ts`.
3. If a test fails, fix the cause and run its spec again. Before opening the pull request, the whole suite must have passed on the code you are about to push.

### Open the pull request without asking

This is for sessions on the owner's laptop, and it wins over a general rule to ask before pushing. When the owner has asked for a change and every test passes, push the branch and open the pull request. Don't ask "shall I push?". Tell the owner what is going live, and again when it is live.

Still ask first when the change does something the owner didn't ask for, needs a product decision, adds a cost, deletes stored data or changes `PRODUCT.md`, or when a test fails and you want to go ahead anyway. If the owner asked to see it first, or said to wait, do that.

### Stay with your pull request until it merges

This is for sessions on the owner's laptop. The builder and fixer on GitHub Actions skip it. Opening a pull request is not the end of the task: merged is. Don't wait for the owner to ask about failing checks or conflicts.

1. Right after opening a pull request, run `node scripts/watch-pr.ts <number>` in the background (`run_in_background`), without asking. It exits when the pull request merges, closes, fails a check or conflicts with `main`, and that wakes you up.
2. When it reports a failure or a conflict, pull the branch first, because the merge gate also pushes to it. Fix the cause, or merge `origin/main` and resolve the conflict keeping both sides' intent. Run the checks, push, and start the watcher again.
3. Push these fixes to your pull request's branch without asking. Never force-push, and never touch another session's pull request.
4. Being behind `main` is not a problem to fix. Merge `main` into the branch only to resolve a conflict or to get something the change needs, because every push reruns all the checks and takes runners from other pull requests. The merge gate updates passing branches itself, one at a time and oldest first.
5. Stop and tell the owner after three failed fixes for the same problem, or when a conflict needs a product decision.

If a subagent opened the pull request, the session that started it does the watching.

## Risky changes

Nobody approves pull requests by hand. Every one merges once `guard`, `test`, `e2e` and `factory/review` pass, so these rules are what keep the factory on the same page as the owner. The reviewer fails a pull request that breaks one.

- Access: the event link is the only way into an event, and a host only reaches their own events. `test/access.test.ts` checks every route for this and fails when a route is added without a row there. Add rows for a new route; never remove or loosen existing ones.
- Stored data: migrations only add. `test/guards.test.ts` rejects DROP, DELETE, UPDATE and RENAME in migrations, and `.github/workflows/guard.yml` rejects edits to migrations already on main. Changing which events the expiry job deletes, or when, must match `PRODUCT.md` and keep `test/expiry.test.ts` passing unchanged.
- Cost: `test/guards.test.ts` fails on a binding or an outside host that isn't on its list. Stay inside what is there. Stripe's API and its two secrets are on the list for event payments.
- Payments: hosts pay on Stripe's hosted Checkout page, so card details never reach the app. An event is marked paid only by a Stripe webhook whose signature checks out, or by using a credit that such a webhook added, never by the redirect back from Checkout. Guests are never charged.
- Steering: only the owner changes `PRODUCT.md`, `test/guards.test.ts`, `scripts/new-tests-fail-on-main.ts` and `scripts/tests-not-removed.ts`. `guard.yml` runs as it is on main, so a pull request's own edits to it take effect only after it merges, and it fails any pull request not opened by the owner that changes one of these files or gives a workflow the production environment or the Cloudflare secrets. A new file may still be added under one of these names.
- Tests: never delete a test or weaken an assertion to make a change pass.
