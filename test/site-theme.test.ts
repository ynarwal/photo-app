import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Theme } from "../src/core/theme";
import { themeCssFile } from "../src/core/theme-css";

const MAIN = "https://example.com";
const ACME = "https://photos.acme.test";
const GLOBEX = "https://photos.globex.test";
const HOST_EMAIL = "theme-host@example.com";
const HOST = "session=s-theme";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const HOST_LOGO = "c0".repeat(16);
const ROSE_FILL = "#c2335f";

const PAID_TOKEN = "d1".repeat(16);
const UNPAID_TOKEN = "d2".repeat(16);
const PERSONAL_TOKEN = "d3".repeat(16);
const GLOBEX_TOKEN = "d4".repeat(16);
const BROKEN_TOKEN = "d5".repeat(16);

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "acme-logo.png",
  icon: null,
  preview: null,
  headingFont: null,
  bodyFont: null,
  headerImage: null,
  privacyUrl: null,
} satisfies Theme;

const ids: Record<string, number> = {};

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeSite(name: string, origin: string): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()).first<{ id: number }>();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(origin).hostname, site!.id),
    env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)").bind(site!.id, HOST_EMAIL, Date.now()),
  ]);
  return site!.id;
}

async function saveTheme(siteId: number, version: number, theme: string) {
  await env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, ?, ?, ?)").bind(siteId, version, theme, Date.now()).run();
}

// Every event has a rose band and a logo of its own, as a host's saved brand would give it.
async function makeEvent(token: string, plan: string, siteId: number | null): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id, wrapper, logo) VALUES (?, ?, ?, ?, ?, ?, ?, 'rose', ?) RETURNING id",
  )
    .bind(HOST_EMAIL, "Launch party", "2026-06-01", token, Date.now(), plan, siteId, HOST_LOGO)
    .first<{ id: number }>();
  await env.PHOTOS.put(`events/${row!.id}/logo/${HOST_LOGO}`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
  return row!.id;
}

function get(url: string, cookie = "guest_name=Ann") {
  return exports.default.fetch(url, { headers: { cookie, accept: "text/html" }, redirect: "manual" });
}

const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const band = (html: string) => html.slice(html.indexOf('<header id="top"'), html.indexOf("</header>"));
const themeLink = (token: string, theme: Theme) => `<link rel="stylesheet" href="/e/${token}/theme/${themeCssFile(theme, ids.acmeSite!)}">`;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("s-theme"), HOST_EMAIL, Date.now() + 3600_000).run();
  const acme = await makeSite("Acme", ACME);
  ids.acmeSite = acme;
  const globex = await makeSite("Globex", GLOBEX);
  await saveTheme(acme, 1, JSON.stringify({ ...THEME, appName: "Acme Old Photos" }));
  await saveTheme(acme, 2, JSON.stringify(THEME));
  await saveTheme(globex, 1, JSON.stringify({ ...THEME, appName: "Globex Photos", corners: "soft", logo: null }));
  await env.PHOTOS.put(`sites/${acme}/acme-logo.png`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
  await env.PHOTOS.put(`sites/${acme}/other.png`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
  ids.paid = await makeEvent(PAID_TOKEN, "guests_50", acme);
  ids.unpaid = await makeEvent(UNPAID_TOKEN, "free", acme);
  ids.personal = await makeEvent(PERSONAL_TOKEN, "guests_50", null);
  ids.globex = await makeEvent(GLOBEX_TOKEN, "guests_50", globex);
  const broken = await makeSite("Broken", "https://photos.broken.test");
  await saveTheme(broken, 1, JSON.stringify({ ...THEME, corners: "pointy" }));
  ids.broken = await makeEvent(BROKEN_TOKEN, "guests_50", broken);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a paid company event's guest page", () => {
  it("links the live theme's stylesheet in place of the band colour, and names the app in the title", async () => {
    const page = await (await get(`${ACME}/e/${PAID_TOKEN}`)).text();
    expect(head(page)).toContain(themeLink(PAID_TOKEN, THEME));
    expect(head(page)).toContain("<title>Launch party · Acme Photos</title>");
    expect(page).not.toContain(ROSE_FILL);
    expect(page).not.toContain("Acme Old Photos");
  });

  it("shows the company's logo in the band and not the host's", async () => {
    const page = await (await get(`${ACME}/e/${PAID_TOKEN}`)).text();
    expect(band(page)).toContain(`<img class="band-logo" src="/e/${PAID_TOKEN}/theme/acme-logo.png" alt="">`);
    expect(page).not.toContain(HOST_LOGO);
  });

  it("keeps the company's logo small in the band, and hides it once the header shrinks on scroll", async () => {
    const page = await (await get(`${ACME}/e/${PAID_TOKEN}`)).text();
    const rules = head(page).slice(head(page).indexOf('<link rel="stylesheet" href="/assets/'));
    expect(rules).toMatch(/body\.event #top \.band-logo \{[^}]*max-width: min\(160px, 40%\); max-height: 28px;[^}]*object-fit: contain;/);
    expect(rules).toContain("body.event #top.has-cover .band-logo { margin-left: var(--space-sm); }");
    expect(rules).toContain("body.event #top.compact .band-logo { display: none; }");
  });

  it("shows the theme on the name form too", async () => {
    const response = await exports.default.fetch(`${ACME}/e/${PAID_TOKEN}/name`, { method: "POST", body: new URLSearchParams({ name: " " }) });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(head(page)).toContain(themeLink(PAID_TOKEN, THEME));
    expect(head(page)).toContain("<title>Launch party · Acme Photos</title>");
  });

  it("never shows a colour the event was once given on its other guest pages, company or personal", async () => {
    const album = await get(`${ACME}/e/${PAID_TOKEN}/album`);
    expect(album.status).toBe(200);
    expect(await album.text()).not.toContain(ROSE_FILL);
    const personalAlbum = await (await get(`${MAIN}/e/${PERSONAL_TOKEN}/album`)).text();
    expect(personalAlbum).toContain("Launch party");
    expect(personalAlbum).not.toContain(ROSE_FILL);
  });

  it("shows no company logo when the theme has none", async () => {
    const page = await (await get(`${GLOBEX}/e/${GLOBEX_TOKEN}`)).text();
    expect(head(page)).toContain("<title>Launch party · Globex Photos</title>");
    expect(band(page)).not.toContain("band-logo");
  });
});

describe("the theme's files", () => {
  it("serve the stylesheet at its hash, kept for a year", async () => {
    const response = await get(`${ACME}/e/${PAID_TOKEN}/theme/${themeCssFile(THEME, ids.acmeSite!)}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(await response.text()).toContain("--accent: #ffcc00;");
    expect((await get(`${ACME}/e/${PAID_TOKEN}/theme/00000000.css`)).status).toBe(404);
  });

  it("serve the live theme's logo from the company's folder, and no other file in it", async () => {
    const logo = await get(`${ACME}/e/${PAID_TOKEN}/theme/acme-logo.png`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await logo.arrayBuffer())).toEqual(PNG_BYTES);
    expect((await get(`${ACME}/e/${PAID_TOKEN}/theme/other.png`)).status).toBe(404);
  });

  it("answer 404 when the theme's logo file is missing", async () => {
    const globexLogo = await get(`${GLOBEX}/e/${GLOBEX_TOKEN}/theme/acme-logo.png`);
    expect(globexLogo.status).toBe(404);
  });

  it("are not served for an unpaid company event, a personal event or another company's event", async () => {
    const file = themeCssFile(THEME, ids.acmeSite!);
    expect((await get(`${ACME}/e/${UNPAID_TOKEN}/theme/${file}`)).status).toBe(404);
    expect((await get(`${MAIN}/e/${PERSONAL_TOKEN}/theme/${file}`)).status).toBe(404);
    expect((await get(`${ACME}/e/${GLOBEX_TOKEN}/theme/${file}`)).status).toBe(404);
    expect((await get(`${GLOBEX}/e/${GLOBEX_TOKEN}/theme/${file}`)).status).toBe(404);
  });
});

describe("events without a live theme", () => {
  it("an unpaid company event looks as it does today: no theme, no band colour and no logo", async () => {
    const page = await (await get(`${ACME}/e/${UNPAID_TOKEN}`)).text();
    expect(head(page)).not.toContain("/theme/");
    expect(head(page)).toContain("<title>Launch party</title>");
    expect(page).not.toContain(ROSE_FILL);
    expect(band(page)).not.toContain("band-logo");
  });

  it("a personal event shows our own look, not the colour or logo it was once given", async () => {
    const page = await (await get(`${MAIN}/e/${PERSONAL_TOKEN}`)).text();
    expect(head(page)).not.toContain("/theme/");
    expect(head(page)).toContain("<title>Launch party</title>");
    expect(page).not.toContain(ROSE_FILL);
    expect(page).not.toContain(HOST_LOGO);
    expect(band(page)).not.toContain("logo");
  });

  it("a paid company event whose saved theme no longer parses shows the app's own look, never the host's, and says why in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const page = await (await get(`https://photos.broken.test/e/${BROKEN_TOKEN}`)).text();
    expect(head(page)).not.toContain("/theme/");
    expect(page).not.toContain(ROSE_FILL);
    expect(page).not.toContain(HOST_LOGO);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^Site \d+'s live theme does not parse, so its events show the app's own look: corners: use one of/));
  });
});

describe("a company event's host page", () => {
  it("hides the colour and logo controls and says the event uses the company's theme", async () => {
    const page = await (await get(`${MAIN}/host/events/${ids.paid}/guest-page`, HOST)).text();
    expect(page).toContain(`<p class="theme-note">This event uses your company's theme.</p>`);
    for (const control of ['id="wrapper-change"', 'id="wrapper-sheet"', 'id="logo-change"', 'id="logo-sheet"']) expect(page).not.toContain(control);
  });

  it("says so on an unpaid company event too, with no paid colour row", async () => {
    const page = await (await get(`${MAIN}/host/events/${ids.unpaid}/guest-page`, HOST)).text();
    expect(page).toContain("This event will use your company's theme once it's paid.");
    expect(page).not.toContain('id="wrapper-change"');
  });

  it("promises the company's theme, not the host's colour and logo, in what an unpaid company event's upgrade gets", async () => {
    const page = await (await get(`${MAIN}/host/events/${ids.unpaid}`, HOST)).text();
    const sheet = page.slice(page.indexOf('id="upgrade-sheet"'));
    expect(sheet).toContain("host controls, your company’s theme on every page guests see, and photos kept for 90 days");
    expect(sheet).toContain("You also get videos of up to 30 seconds, the slideshow");
    expect(sheet).not.toContain("your colour and a logo");
  });

  it("has no way to send a new colour or logo to a paid company event, and keeps what it has", async () => {
    const post = (path: string, body: FormData) => exports.default.fetch(`${MAIN}/host/events/${ids.paid}/${path}`, { method: "POST", headers: { cookie: HOST }, body, redirect: "manual" });
    const colour = new FormData();
    colour.append("wrapper", "plum");
    expect((await post("wrapper", colour)).status).toBe(404);
    const logo = new FormData();
    logo.append("logo", new File([PNG_BYTES], "logo.png", { type: "image/png" }));
    expect((await post("logo", logo)).status).toBe(404);
    expect(await env.DB.prepare("SELECT wrapper, logo FROM events WHERE id = ?").bind(ids.paid).first()).toEqual({ wrapper: "rose", logo: HOST_LOGO });
  });

  it("has no colour or logo controls on a personal event either", async () => {
    const page = await (await get(`${MAIN}/host/events/${ids.personal}/guest-page`, HOST)).text();
    expect(page).not.toContain('<p class="theme-note">');
    for (const control of ['id="wrapper-change"', 'id="wrapper-sheet"', 'id="logo-change"', 'id="logo-sheet"']) expect(page).not.toContain(control);
  });
});
