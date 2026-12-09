# Rules for agents working on this repo

`PRODUCT.md` says what to build and wins over everything else. `docs/factory.md` says how the factory works.

## Making a change

- Do one issue per pull request, and keep it small. If an issue is too big, do the first useful slice and say what is left.
- Before committing, run `npm run typecheck` and `npm test`. Both must pass.
- Every change in behaviour comes with a test that would fail without it.
- Don't edit `.github/workflows/`. The factory's bot is not allowed to, and the push will be rejected.
- Don't add a paid service or anything with a running cost.

## Storage and tests

The Worker has two bindings, typed in `src/env.d.ts`: `DB` is a D1 (SQLite) database and `PHOTOS` is an R2 bucket for photo files.

Schema changes are new numbered SQL files in `migrations/`, made with `npx wrangler d1 migrations create photo-app <name>`. Never edit a migration that is already on main. Deploys apply new migrations before the new code goes live, so a migration must work with the code that is running now.

Tests run inside the Workers runtime against a local D1 and R2, with all migrations applied. Call the Worker with `exports.default.fetch(...)` from `cloudflare:workers`, and reach the bindings with `env` from `cloudflare:test`. See `test/` for examples.

End-to-end tests in `e2e/` drive a phone-sized Chromium against `wrangler dev` with Playwright. They run only on CI runners, never on a laptop: the builder and fixer run `npm run e2e` inside their jobs, and a local session leaves them to CI. A new page or flow that guests or hosts use gets an e2e test. `e2e/privacy.spec.ts` checks that one event's link never shows another event; when photos exist, extend it to photo and thumbnail URLs too. Sign hosts in by inserting a session row, as that file does.

## Code style

- TypeScript, strict. Keep code simple and flat: early returns, plain functions, no layers that only forward calls.
- Don't write comments that restate the code. One short line is fine for a constraint that would otherwise be lost.
- Constants are `UPPER_CASE` with no leading underscore.
- Parse input at the edge into precise types, and pass those types inward. Don't re-check them later.

## Design work

For pages and components that guests or hosts see, use the impeccable skill in `.claude/skills/impeccable`. `DESIGN.md` is the owner's chosen look and wins over the current styles: anything you touch should move toward it, and never away. Never run its `init` or let it edit `PRODUCT.md`: the owner writes that file. It may refresh `DESIGN.md` from shipped code, but it must not change the direction.

## Commits and pull requests

- Commit messages are one line, in the imperative ("Add guest upload form").
- No co-author lines, and no "Generated with" footers anywhere.
- Pull request text is short plain English: what changed, why, and how it was tested.

## Risky changes

Nobody approves pull requests by hand. Every one merges once `test`, `e2e` and `factory/review` pass, so these rules are what keep the factory on the same page as the owner. The reviewer fails a pull request that breaks one.

- Access: the event link is the only way into an event, and a host only reaches their own events. `test/access.test.ts` checks every route for this and fails when a route is added without a row there. Add rows for a new route; never remove or loosen existing ones.
- Stored data: migrations only add. `test/guards.test.ts` rejects DROP, DELETE, UPDATE and RENAME in migrations, and CI rejects edits to migrations already on main. Changing which events the expiry job deletes, or when, must match `PRODUCT.md` and keep `test/expiry.test.ts` passing unchanged.
- Cost: `test/guards.test.ts` fails on a new binding or a new outside host. Stay inside what is there.
- Steering: the factory never changes `PRODUCT.md` or `test/guards.test.ts`. CI fails a `factory/` branch that does. Only the owner edits them.
- Tests: never delete a test or weaken an assertion to make a change pass.
