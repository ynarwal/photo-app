# Setting up a company's site

A company gets its own web address, its own look and a list of people who may manage its events. You set each one up on the admin pages at `/admin`, or from a folder with `scripts/site.ts`.

## The admin pages

Only the emails in the `ADMIN_EMAILS` secret can open `/admin`, with commas between them. To everyone else, and while the secret isn't set, the address doesn't exist. Set it once, then sign in as usual:

```sh
npx wrangler secret put ADMIN_EMAILS
```

On your own computer, pass it to the dev server instead: `npm run dev -- --var ADMIN_EMAILS:you@example.com`.

`/admin` lists the companies and adds new ones. A company's page shows everything about it: its name, web addresses, members, look, published looks and events. The preview beside the look changes as you edit, and lists what would be refused. Nothing changes for guests until you press Publish, and then every paid event of the company has the new look on its next page load. Each publish is kept as a version, and Restore publishes an old one again.

A new address still needs the Cloudflare steps under "Pointing a hostname at the Worker" below. A company can't be deleted, because its events belong to it.

## From a folder

The script does the same job from a folder that lives outside the repo. The folder is the truth: every run makes the site match it. So don't run it from an old folder on a company you have since changed on the admin pages, or it puts the old name, addresses, members and look back.

```sh
node scripts/site.ts ~/companies/acme --apply
```

Leave off `--apply` to see what would change and the SQL, without writing anything. Add `--remote` to work on the production database and bucket (a dry run then still reads production to plan); with `--remote --apply` the script asks you to type the name the site has now before it writes, so a folder that matched another company by mistake shows up. Without `--remote` it works on the local database that `npm run dev` uses (run `npx wrangler d1 migrations apply photo-app --local` first).

The folder holds up to eight files:

```
acme/
  site.json
  theme.json
  logo.png
  icon.png
  preview.jpg
  heading.woff2
  body.woff2
  header.jpg
```

`site.json` names the company, its hostnames and its members:

```json
{
  "name": "Acme",
  "hostnames": { "primary": "photos.acme.com", "others": ["acme.everyone.camera"] },
  "members": ["ann@acme.com", "bob@acme.com"]
}
```

The primary hostname is the one guest links use. `theme.json` is a theme as `src/core/theme.ts` describes it, and its `logo` names the image file in the folder (PNG, JPEG, WebP or GIF, under 2 MB), or is `null`. Its `icon` names the app icon in the folder, or is left out or `null` to keep ours. The icon must be a 512 by 512 PNG under 1 MB, opaque and square, since each phone cuts its own shape from it. On the company's address, a paid event's pages, its slideshow, its home-screen icon and its install manifest use it, and so do the privacy, terms, not-found and offline pages. Unpaid events keep our icon.

Its `preview` names the link preview image in the folder: what a chat app shows when a guest pastes a paid event's link. It must be a 1200 by 630 PNG or JPEG under 300 KB, since some chat apps leave out a bigger image; a JPEG is usually small enough. Left out or `null`, the preview shows the event's name and the app's name with no image, never ours. A company's address never serves our own preview image. Unpaid events keep ours.

Its `headingFont` and `bodyFont` name woff2 fonts in the folder, under 2 MB each, or are left out or `null` to keep ours. The heading font is used for headings and the event's title, and the body font for everything else, on every page a paid event's guests see. Both can name the same file. The company must make sure its font licence allows serving the font on the web.

With `"header": "image"`, `headerImage` names a PNG or JPEG in the folder, under 2 MB, that sits behind the event page's header. The header is filled with the brand colour at 75% over it, so a photo shows through faintly, and the on-brand text must stay readable over both a black and a white image. A wide photo works best. With any other header, `headerImage` must be left out or `null`. Emails use the plain brand colour.

The script checks everything before it writes: the theme goes through the Worker's own parser, so text without enough contrast is refused with a colour that would pass. Hostnames must be bare (no `https://`, port, path or trailing dot) and are lower-cased; emails are lower-cased. Every problem is printed at once.

## What a rerun does

The script finds the site by any of the folder's hostnames, so you can change the primary. It refuses a folder whose hostnames belong to two different sites, and a folder whose name matches a site none of its hostnames do, so replacing every hostname can't quietly make a second company.

A rerun adds the hostnames and members the folder lists and removes the ones it doesn't, so someone who leaves loses access, and renames the site if the name changed. It always saves the theme as a new version, and the newest is live, so going back means rerunning an older copy of the folder. The logo is uploaded to R2 as `sites/<id>/logo-<hash>.png`, named by its contents, because browsers keep a logo for a year by its name. The icon goes up the same way as `sites/<id>/icon-<hash>.png`, and the preview image as `sites/<id>/preview-<hash>.jpg` (or `.png`). They all go up before the rows are written.

## Pointing a hostname at the Worker

The admin pages and the script only write rows and files. The hostnames reach the Worker through Cloudflare for SaaS on the everyone.camera zone, which you set up by hand. It is included on the Free plan for 100 custom hostnames, then costs $0.10 a month each ([plans](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/)).

Once for the zone:

1. Turn on Cloudflare for SaaS.
2. Add a proxied record that points nowhere, `customers.everyone.camera AAAA 100::`, and set it as the fallback origin under Custom Hostnames.
3. Add the Worker route `*/*` on the zone. One route covers every custom hostname ([Worker as origin](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/)).

For each company:

1. Add its hostname, such as `photos.acme.com`, under Custom Hostnames with HTTP validation.
2. The company adds `photos.acme.com CNAME customers.everyone.camera` at its DNS host. Cloudflare issues the certificate once the CNAME is live. A CAA record that leaves out Cloudflare's certificate authorities blocks it. A bare domain like `acme.com` needs a paid add-on, so use a subdomain.
3. For the fallback address `acme.everyone.camera`, add one proxied record for it in the zone (`AAAA 100::`). Universal SSL covers one level of subdomain. Don't add a wildcard record: a hostname with no row is served as the main site, so every `anything.everyone.camera` would show the landing page and sign-in.

Two things are not yet checked. One is whether a custom hostname you delete stops reaching the Worker. The other is whether `wrangler deploy` in CI keeps a `*/*` route that was added in the dashboard. Test both before relying on them.
