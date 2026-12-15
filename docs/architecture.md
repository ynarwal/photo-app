# Architecture

photo-app is moving from flat files in `src/` to a small core with features that plug into it, like Simon Willison's `llm` and Datasette, but with a static registry: a plain array, with no dynamic loading. This page describes that target and the rules `test/architecture.test.ts` checks on the way there. Today most of the code still sits flat in `src/`, and most routes still go through `legacyFetch` in `src/index.ts`; it moves over one feature at a time.

## Target

`src/core/` holds what every feature shares: the row types (`src/core/db-rows.generated.ts`), `EventRow` and `EVENT_COLUMNS`, finding an event and checking access, host sessions, the HTML helpers, the layout and the email layout. It also holds `feature.ts`, which defines the `Feature` type and the hook names. Core never imports a feature.

Each feature lives in `src/features/<name>/`:

- `index.ts` is the feature's only front door. It exports a `Feature` with its name, its Hono routes, its base path, any hooks and any scheduled jobs. Other features import only this file.
- `routes.ts` is a `new Hono<AppEnv>()`. It parses input into precise types, calls queries and renders views. The logic lives here or in plain functions beside it. There is no service layer.
- `queries.ts` is the only file in the feature that uses `env.DB` or `env.PHOTOS`.
- `views.tsx` is JSX only, with no `env`, no `Request` and no queries.

`src/features/index.ts` is the registry, a plain array of features. Only `src/index.ts` imports it. `src/index.ts` mounts each feature with `app.route(basePath, feature.routes)` and runs each feature's scheduled jobs from `scheduled()`. Through middleware, it puts `emit` and the loaded event on the context (`c.var`).

Middleware takes the place of the order in today's regex router. Event routes under `/e/:token` share middleware that loads the event and applies the link, password, invite-only and reveal rules. Host routes under `/host` share host-session middleware that checks the host owns the event. A feature can set `paidOnly`, and one paid-plan check then sits in front of its routes.

Features talk to each other through hooks, of two kinds. Contributions are things the core builds from every feature, such as cards on the host event page, files in the zip and nightly jobs. Events are announcements: a feature calls `c.var.emit("photoUploaded", …)` and other features react, so a feature never imports another just to tell it something happened. Add a hook only when a move needs it, and don't design hooks that nothing calls yet.

## Rules

`test/architecture.test.ts` reads every server file (everything under `src/` except `src/client/`) and fails when one breaks a rule. Type-only imports count as imports.

- `import-cycle`: the file imports itself through a chain of other files. The failure shows the shortest loop, so you can see which import to break.
- `storage-outside-queries`: the file uses `env.DB`, `.prepare(`, `.batch(` or `env.PHOTOS`, and isn't a `queries.ts`.
- `view-uses-server-code`: a `views.tsx` imports a `queries.ts` or `routes.ts`, or uses `env` or `Request`.
- `core-imports-feature`: a file in `src/core/` imports anything in `src/features/`.
- `feature-imports-feature-internals`: a file in one feature imports a file in another feature other than its `index.ts`.
- `registry-out-of-sync`: a folder in `src/features/` is missing from `src/features/index.ts`, or the registry imports a feature that has no folder.
- `registry-imported-outside-index`: a file other than `src/index.ts` imports `src/features/index.ts`.

## The baseline

The code broke some of these rules before the test existed. Those files are listed by rule in `test/architecture-baseline.json`, and the list only shrinks. When you fix a file, delete its entry: the test fails while a listed file no longer breaks its rule, and says which entry to delete.

Never add an entry. `npm test` runs `scripts/architecture-baseline.ts`, which compares the list with main's and fails on any entry main doesn't have. The one exception is a listed file that moved and still breaks its rule: keep its entry under the new path, and add a commit with a trailer line `Baseline-moved: <old path> to <new path>`. Even then, no rule's list may get longer than it is on main.
