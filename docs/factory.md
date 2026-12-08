# The factory

The factory is a set of GitHub Actions workflows that build, test, ship and watch this app with little help from a person. `PRODUCT.md` tells it what to build. This file explains how it works, stage by stage, and what went wrong while building it.

To stop every agent at once, set the repository variable `FACTORY_ENABLED` to `false`.

## Stage 1: the plain pipeline

No agents yet. Every pull request runs the type check and the tests. Every push to `main` runs them again and, if they pass, deploys the Worker to https://photos.ynarwal.com with `wrangler deploy`. See `.github/workflows/ci.yml`.

The deploy needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token made from the "Edit Cloudflare Workers" template, with the ynarwal.com zone) and `CLOUDFLARE_ACCOUNT_ID`.
