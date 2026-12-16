# photo-app

Share photos from a wedding, trip or party in one place. Guests scan a QR code, upload from their phone and see everyone's photos. It runs on Cloudflare Workers.

```
npm install && npm run dev
```

Run `npm test` and `npm run typecheck` before pushing.

`npm run seed` fills your local database and bucket with the same five test events every time (a busy wedding, an empty event, a long name with photos awaiting approval, a "Just me" event and one about to expire). It prints each guest link and a one-use host sign-in link. Running it again resets those events.

What to build lives in `PRODUCT.md`. Most changes are made by an automated factory of agents running in GitHub Actions; `docs/factory.md` explains how it works.

## Post-deploy smoke test

`npm run smoke` checks a live site: guest page, upload, thumbnail, delete, and that another event's link gets 404. It needs a long-lived hidden event and these env variables:

- `SMOKE_SITE_URL`: the site, e.g. `https://photos.ynarwal.com`
- `SMOKE_EVENT_LINK`: the hidden smoke event's guest link
- `SMOKE_OTHER_EVENT_LINK` (optional): another event's link; defaults to an unknown token

The deploy job in `.github/workflows/ci.yml` runs it after the `/health` check and rolls the deploy back if it fails. It reads `SMOKE_EVENT_LINK` and `SMOKE_OTHER_EVENT_LINK` from secrets in the `production` environment, and skips with a warning while `SMOKE_EVENT_LINK` is unset.
