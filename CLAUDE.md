# Rules for agents working on this repo

`PRODUCT.md` says what to build and wins over everything else. `docs/factory.md` says how the factory works.

## Making a change

- Do one issue per pull request, and keep it small. If an issue is too big, do the first useful slice and say what is left.
- Before committing, run `npm run typecheck` and `npm test`. Both must pass.
- Every change in behaviour comes with a test that would fail without it.
- Don't edit `.github/workflows/`. The factory's bot is not allowed to, and the push will be rejected.
- Don't add a paid service or anything with a running cost.
- For any change to a page's HTML, CSS or layout, follow the `ui-review` skill in `.claude/skills/ui-review/`: look at the screenshots before you finish.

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

## Commits and pull requests

- Commit messages are one line, in the imperative ("Add guest upload form").
- No co-author lines, and no "Generated with" footers anywhere.
- Pull request text is short plain English: what changed, why, and how it was tested.

## Needs owner approval

If a change does any of these, say so in your summary so the pull request gets the `needs-owner` label:

- Changes the access rules themselves: how sign-in or sessions work, what an event link or token grants, or lets someone see or change an event they could not before.
- Drops, rewrites or deletes existing stored data in a migration, or changes which events the expiry job deletes or when.
- Adds cost.
- Changes the factory's own workflows and permissions.
- Changes `PRODUCT.md`.

These don't need the owner on their own: a new route or page that uses the existing event-link or host checks, an additive migration (new table, new nullable column), a host-only action on the host's own event, or cleaning up a new table's rows when its photo or event is deleted.
