# everyone.camera

Share photos from a wedding, trip or party in one place. Guests scan a QR code, upload from their phone and see everyone's photos. It runs on Cloudflare Workers.

```
npm install && npm run dev
```

Run `npm test` and `npm run typecheck` before pushing.

`npm run seed` fills your local database and bucket with the same five test events every time (a busy wedding, an empty event, a long name with photos awaiting approval, a "Just me" event and one about to expire). It prints each guest link and a one-use host sign-in link. Running it again resets those events.

What to build lives in `PRODUCT.md`. Most changes are made by an automated factory of agents running in GitHub Actions; `docs/factory.md` explains how it works.

## Your domain

The site's domain and the address it sends email from are not in the code. Each deploy from `main` takes them from two repository secrets, and fails early if either is missing:

```
gh secret set SITE_DOMAIN --body photos.example.com
gh secret set EMAIL_FROM --body photos@example.com
```

`SITE_DOMAIN` is a bare host name, without `https://`. The deploy attaches it to the Worker as a custom domain, so it must be on a zone in your Cloudflare account. `EMAIL_FROM` is a bare address on a domain you have verified in Resend. The privacy page also shows it as the contact address. Locally, links use `http://localhost:8787` and email comes from `hello@example.test`, the defaults in `wrangler.jsonc`.

## Post-deploy smoke test

`npm run smoke` checks a live site: guest page, upload, thumbnail, delete, and that another event's link gets 404. It needs a long-lived hidden event and these env variables:

- `SMOKE_SITE_URL`: the site, e.g. `https://photos.example.com`
- `SMOKE_EVENT_LINK`: the hidden smoke event's guest link
- `SMOKE_OTHER_EVENT_LINK` (optional): another event's link; defaults to an unknown token

The deploy job in `.github/workflows/ci.yml` runs it after the `/health` check and rolls the deploy back if it fails. It builds `SMOKE_SITE_URL` from `SITE_DOMAIN` and reads `SMOKE_EVENT_LINK` and `SMOKE_OTHER_EVENT_LINK` from repository secrets, and skips with a warning while `SMOKE_EVENT_LINK` is unset.

## License

The code is licensed under the GNU Affero General Public License v3.0 (see `LICENSE`). You can run, change and share it, but if you run a changed version as a service for others, you have to publish your changes under the same license.
