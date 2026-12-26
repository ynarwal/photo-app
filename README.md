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

### Moving to a new domain

`REDIRECT_DOMAIN` is an optional second address that sends visitors to the same page on `SITE_DOMAIN`, so printed QR codes and shared links keep working after a move. Someone who has used that address before stays on it, because their sign-in, their own photos and any unsent uploads are stored in the browser under it.

The Cloudflare token needs access to both zones. Move in two steps, so a problem with the new domain never takes the site down:

1. Set `REDIRECT_DOMAIN` to the new domain and deploy. Open it and check that it lands on the current site.
2. Set `SITE_DOMAIN` to the new domain and `REDIRECT_DOMAIN` to the old one, and deploy again.

Keep `REDIRECT_DOMAIN` set after that. A deploy without it detaches the old address.

## Going live

Payments and email need three secrets on the live Worker. Set each one with Wrangler and paste the value when asked:

```
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put RESEND_API_KEY
```

`STRIPE_SECRET_KEY` is the live secret key from the Stripe dashboard. `RESEND_API_KEY` is the Resend key for the domain `EMAIL_FROM` is on.

`STRIPE_WEBHOOK_SECRET` is the signing secret of a webhook endpoint you add in Stripe. Point it at `https://<your domain>/stripe/webhook` and turn on these four events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `charge.refunded`
- `charge.dispute.closed`

Without the first two, a host pays and the event never upgrades. Without the third, a refund you make in the Stripe dashboard leaves the event on its paid plan and a refunded pack keeps its credits. Without the fourth, a dispute the host wins with their bank does the same.

`/health` reports `payments_configured` and `email_configured` as true or false, never the values. After each deploy, CI reads them and the run goes red if either is false. That deploy is not rolled back, because the version before has the same secret missing.

Refunds are made in the Stripe dashboard. A full refund of an event's payment moves the event back to the plan it had before that payment. Its photos, settings and expiry date stay as they are. A partial refund changes nothing. A payment that bought nothing (a second payment for the same size, or one for a deleted event) is refunded by the webhook itself, and an upgrade paid at the full price gets back what it paid over the difference. A dispute the host wins with their bank (Stripe says the dispute was lost) counts as a full refund of that payment. A dispute that is opened, or that we win, changes nothing.

## Feature flags and R2 secrets on the live site

Feature flags are Wrangler secrets, so switching one doesn't need a deploy. A flag is on only when its value is `on`. These were set on the live site on 20 December 2026:

- `FEATURE_FLAG_AI` is not set, so it is off. It lets hosts run their events by asking an AI assistant. `docs/host-agent.md` explains it.
- `VAPID_PRIVATE_KEY` is not set, so photo notifications are off. It signs them. `docs/notifications.md` explains the setup.
- `FEATURE_FLAG_PHOTO_LOCATION` is `off`. It lets hosts of paid events save where new photos were taken.
- `FEATURE_FLAG_PRESIGNED_URLS` is `on`. Browsers send and fetch photo files straight from R2. `docs/presigned-urls.md` explains the setup.
- `R2_BUCKET_URL`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` are set. Presigned links need all three.

To switch a flag, pipe in the new value, then update this list:

```
printf off | npx wrangler secret put FEATURE_FLAG_PRESIGNED_URLS
```

For the R2 secrets, run `npx wrangler secret put R2_BUCKET_URL` (or one of the other two names) and paste the value when asked. Never write their values in this repo. `npx wrangler secret list` shows which secrets are set, but not their values.

## Post-deploy smoke test

`npm run smoke` checks a live site: guest page, upload, thumbnail, delete, and that another event's link gets 404. It needs a long-lived hidden event, dated today or earlier so that guests can already add photos, and these env variables:

- `SMOKE_SITE_URL`: the site, e.g. `https://photos.example.com`
- `SMOKE_EVENT_LINK`: the hidden smoke event's guest link
- `SMOKE_OTHER_EVENT_LINK` (optional): another event's link; defaults to an unknown token

The deploy job in `.github/workflows/ci.yml` runs it after the `/health` check and rolls the deploy back if it fails. It builds `SMOKE_SITE_URL` from `SITE_DOMAIN` and reads `SMOKE_EVENT_LINK` and `SMOKE_OTHER_EVENT_LINK` from repository secrets, and skips with a warning while `SMOKE_EVENT_LINK` is unset.

## License

The code is licensed under the GNU Affero General Public License v3.0 (see `LICENSE`). You can run, change and share it, but if you run a changed version as a service for others, you have to publish your changes under the same license.
