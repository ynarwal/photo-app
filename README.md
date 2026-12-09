# photo-app

Share photos from a wedding, trip or party in one place. Guests scan a QR code, upload from their phone and see everyone's photos. It runs on Cloudflare Workers.

```
npm install && npm run dev
```

Run `npm test` and `npm run typecheck` before pushing.

What to build lives in `PRODUCT.md`. Most changes are made by an automated factory of agents running in GitHub Actions; `docs/factory.md` explains how it works.

## Post-deploy smoke test

`npm run smoke` checks a live site: guest page, upload, thumbnail, delete, and that another event's link gets 404. It needs a long-lived hidden event and these env variables:

- `SMOKE_SITE_URL`: the site, e.g. `https://photos.ynarwal.com`
- `SMOKE_EVENT_LINK`: the hidden smoke event's guest link
- `SMOKE_OTHER_EVENT_LINK` (optional): another event's link; defaults to an unknown token
