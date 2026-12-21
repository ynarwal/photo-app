# Setting up a company's site

A company gets its own web address, its own look and a list of people who may manage its events. You set each one up by hand from a folder that lives outside the repo, with `scripts/site.ts`. The folder is the truth: every run makes the site match it.

```sh
node scripts/site.ts ~/companies/acme --apply
```

Leave off `--apply` to see what would change and the SQL, without writing anything. Add `--remote` to work on the production database and bucket (a dry run then still reads production to plan); with `--remote --apply` the script asks you to type the name the site has now before it writes, so a folder that matched another company by mistake shows up. Without `--remote` it works on the local database that `npm run dev` uses (run `npx wrangler d1 migrations apply photo-app --local` first).

The folder holds three files:

```
acme/
  site.json
  theme.json
  logo.png
```

`site.json` names the company, its hostnames and its members:

```json
{
  "name": "Acme",
  "hostnames": { "primary": "photos.acme.com", "others": ["acme.everyone.camera"] },
  "members": ["ann@acme.com", "bob@acme.com"]
}
```

The primary hostname is the one guest links use. `theme.json` is a theme as `src/core/theme.ts` describes it, and its `logo` names the image file in the folder (PNG, JPEG, WebP or GIF, under 2 MB), or is `null`.

The script checks everything before it writes: the theme goes through the Worker's own parser, so text without enough contrast is refused with a colour that would pass. Hostnames must be bare (no `https://`, port, path or trailing dot) and are lower-cased; emails are lower-cased. Every problem is printed at once.

## What a rerun does

The script finds the site by any of the folder's hostnames, so you can change the primary. It refuses a folder whose hostnames belong to two different sites, and a folder whose name matches a site none of its hostnames do, so replacing every hostname can't quietly make a second company.

A rerun adds the hostnames and members the folder lists and removes the ones it doesn't, so someone who leaves loses access, and renames the site if the name changed. It always saves the theme as a new version, and the newest is live, so going back means rerunning an older copy of the folder. The logo is uploaded to R2 as `sites/<id>/logo-<hash>.png`, named by its contents, because browsers keep a logo for a year by its name. It goes up before the rows are written.

The script only writes rows and files. Pointing the hostname at the Worker in Cloudflare is a separate step that isn't written down here yet.
