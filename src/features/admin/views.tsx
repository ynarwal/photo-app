import { clientScriptUrl } from "../../core/client-scripts";
import { HOST_MANIFEST_PATH, formatCount, installHead, raw } from "../../core/html";
import { AppBar, BACK_TO_EVENTS, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { Layout, NOINDEX_TAG, SheetHeader, renderPage } from "../../core/layout";
import { SITE_NAME_MAX } from "../../core/site-setup";
import type { Theme } from "../../core/theme";
import { themeFonts } from "../../core/theme-css";
import { Toast } from "../../core/toast";
import { LookCard } from "./look-card";
import { Swatches, TextField, counted, savedOn } from "./parts";
import { AddressesCard, EventsCard, HistoryCard, MembersCard } from "./site-cards";
import type { SiteCard, SiteDetails } from "./site-details";
import { ADMIN_CSS, SITES_CSS, SITE_CSS } from "./styles";
import { formOf, type ReadField } from "./theme-form";

// What the page says after a save, by the word the save puts in the address.
const DONE_MESSAGES: Record<Done, string> = {
  created: "Company created",
  renamed: "Name saved",
  "hostname-added": "Address added",
  "hostname-removed": "Address removed",
  primary: "Guest links use the new address",
  "member-added": "Member added",
  "member-removed": "Member removed",
  theme: "Published. Guests see it now",
  restored: "Restored. Guests see it now",
};

export type Refusal = { form: "name" | "hostname" | "member" | "theme" | "restore"; errors: string[]; read: ReadField };
export type NewSiteRefusal = { read: ReadField; name: string[]; hostname: string[] };

export type Done = "created" | "renamed" | "hostname-added" | "hostname-removed" | "primary" | "member-added" | "member-removed" | "theme" | "restored";

type SitesPageProps = { email: string; sites: SiteCard[]; refusal: NewSiteRefusal | null };
type SitePageProps = { site: SiteDetails; theme: Theme; brokenTheme: string[]; refusal: Refusal | null; done: string | null };

const HEAD = (
  <>
    {raw(NOINDEX_TAG)}
    {raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))}
  </>
);

export function sitesPage({ email, sites, refusal }: SitesPageProps): Promise<Response> {
  const read: ReadField = refusal?.read ?? (() => "");
  return renderPage(
    <Layout title="Company sites" head={HEAD} css={ADMIN_CSS + SITES_CSS} bodyClass="host admin">
      <AppBar title="Company sites" back={BACK_TO_EVENTS} />
      <HostMain>
        <p class="who">{email}</p>
        {sites.length === 0 ? <p>No companies yet. Add the first one below.</p> : null}
        <ul class="sites">
          {sites.map((site) => (
            <li>
              <a class="site-row" href={`/admin/sites/${site.id}`}>
                <Swatches theme={site.theme} />
                <span class="text">
                  <strong>{site.name}</strong>
                  <small>{site.hostname ?? "No address"}</small>
                  <small>
                    {counted(site.events, "event", "events")}, {formatCount(site.paid_events)} paid · {counted(site.members, "member", "members")}
                    {site.theme === null ? " · No look yet" : ""}
                  </small>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <form class="card" method="post" action="/admin/sites">
          <h2 class="section-label">Add a company</h2>
          <TextField id="name" label="Company name" name="name" value={read("name")} errors={refusal?.name ?? []} maxlength={SITE_NAME_MAX} />
          <TextField id="hostname" label="Web address" name="hostname" value={read("hostname")} errors={refusal?.hostname ?? []} placeholder="photos.acme.com" hint="Guest links use this address. You can add more later." />
          <button type="submit">Add company</button>
        </form>
      </HostMain>
    </Layout>,
    refusal ? 400 : 200,
  );
}

export function sitePage({ site, theme, brokenTheme, refusal, done }: SitePageProps): Promise<Response> {
  const errorsOf = (form: Refusal["form"]) => (refusal?.form === form ? refusal.errors : []);
  const valueOf = (form: Refusal["form"], name: string, saved: string) => (refusal?.form === form ? refusal.read(name) : saved);
  const fonts = themeFonts(theme, site.id);
  const primary = site.hostnames.find((row) => row.is_primary === 1);
  const paid = site.events.filter((event) => event.plan !== "free").length;
  const path = `/admin/sites/${site.id}`;
  const message = Object.entries(DONE_MESSAGES).find(([word]) => word === done)?.[1];
  return renderPage(
    <Layout title={site.name} head={HEAD} css={`${ADMIN_CSS}${SITE_CSS}${fonts.faces}.admin { --mock-body: ${fonts.body}; --mock-heading: ${theme.headingFont ? fonts.heading : fonts.body}; }`} bodyClass="host admin">
      <AppBar title={site.name} back={{ href: "/admin", label: "Company sites" }} />
      <HostMain>
        <p class="facts">
          {primary ? <a href={`https://${primary.hostname}/privacy`}>{primary.hostname}</a> : "No address"} · {counted(site.events.length, "event", "events")}, {formatCount(paid)} paid ·{" "}
          {counted(site.members.length, "member", "members")} · Added {savedOn(site.created_at)}
        </p>
        <div class="cards">
          <LookCard site={site} theme={theme} brokenTheme={brokenTheme} read={refusal?.form === "theme" ? refusal.read : formOf(theme)} errors={errorsOf("theme")} />
          <AddressesCard path={path} hostnames={site.hostnames} given={valueOf("hostname", "hostname", "")} errors={errorsOf("hostname")} />
          <MembersCard path={path} members={site.members} given={valueOf("member", "email", "")} errors={errorsOf("member")} />
          <form class="card" method="post" action={`${path}/name`}>
            <h2 class="section-label">Company name</h2>
            <TextField
              id="name"
              label="Name"
              name="name"
              value={valueOf("name", "name", site.name)}
              errors={errorsOf("name")}
              maxlength={SITE_NAME_MAX}
              hint="Members see it when they choose whose event it is. Guests see the app name instead, once there is a look."
            />
            <button type="submit" class="secondary">
              Save name
            </button>
          </form>
          <HistoryCard path={path} themes={site.themes} errors={errorsOf("restore")} />
          <EventsCard events={site.events} />
        </div>
      </HostMain>
      <ConfirmSheet />
      <Toast />
      <script type="module" src={clientScriptUrl("admin-site")} id="admin-script" data-done={message}></script>
    </Layout>,
    refusal ? 400 : 200,
  );
}

function ConfirmSheet() {
  return (
    <dialog id="confirm-sheet" class="sheet" aria-labelledby="confirm-title">
      <SheetHeader>
        <h2 id="confirm-title"></h2>
      </SheetHeader>
      <p id="confirm-warning" class="hint"></p>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
      <button type="button" class="danger" id="confirm-remove">
        Remove
      </button>
    </dialog>
  );
}
