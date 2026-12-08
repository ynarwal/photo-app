# The factory

The factory is a set of GitHub Actions workflows that build, test, ship and watch this app with little help from a person. `PRODUCT.md` tells it what to build. This file explains how it works, stage by stage, and what went wrong while building it.

To stop every agent at once, set the repository variable `FACTORY_ENABLED` to `false`.

## Stage 1: the plain pipeline

No agents yet. Every pull request runs the type check and the tests. Every push to `main` runs them again and, if they pass, deploys the Worker to https://photos.ynarwal.com with `wrangler deploy`. See `.github/workflows/ci.yml`.

The deploy needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token made from the "Edit Cloudflare Workers" template, with the ynarwal.com zone) and `CLOUDFLARE_ACCOUNT_ID`.

## Stage 2: builder and reviewer

The agents act as their own GitHub App, not as the built-in `GITHUB_TOKEN`. That matters for two reasons. GitHub doesn't let `GITHUB_TOKEN` trigger other workflows, so pull requests opened with it would never run CI or the reviewer. And the App has no Workflows permission, so GitHub itself rejects any push from an agent that changes `.github/workflows/`.

The builder (`.github/workflows/builder.yml`) takes the oldest open issue labelled `ready`, but only when no pull request labelled `factory` is open, so there is one change in flight at a time. It runs on a label change, when a pull request closes, hourly, and by hand. It swaps the issue's label to `in-progress`, asks Claude to implement it on a `factory/issue-N` branch, and opens the pull request from Claude's summary. If Claude can't finish, the issue gets `needs-human` and a comment saying why.

The reviewer (`.github/workflows/reviewer.yml`) runs on pull requests opened by the bot or the owner. It comments with its findings and sets a commit status called `factory/review`. It can't approve, because GitHub doesn't let a pull request's author approve it, and the builder and reviewer share the bot's identity.

Agents only follow the owner and the bot. Only people with write access can apply labels, the builder reads an issue's title and body but not its comments, and pull requests from forks are skipped.

Setup it needs: repository variables `FACTORY_ENABLED` (`true` to run), `FACTORY_APP_CLIENT_ID` and `FACTORY_BOT` (the App's bot login), and secrets `FACTORY_APP_PRIVATE_KEY` and `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`). Factory runs count against the owner's Claude subscription limits.
