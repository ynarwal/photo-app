import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { mixColours, type Theme } from "../src/core/theme";
import { themeCss } from "../src/core/theme-css";

const MAIN = "https://example.com";
const ACME = "https://photos.acme.test";
const GLOBEX = "https://photos.globex.test";
const HOST_EMAIL = "company-pages@example.com";
const HOST_LOGO = "c1".repeat(16);
const ROSE_FILL = "#c2335f";
const OUR_NAMES = ["everyone.camera", "everyone<span", "wm-dot", new URL(SITE_ORIGIN).host];

const PAID = "e1".repeat(16);
const LOCKED = "e2".repeat(16);
const INVITE_ONLY = "e3".repeat(16);
const WAITING = "e4".repeat(16);
const UNPAID_LOCKED = "e5".repeat(16);
const PERSONAL_LOCKED = "e6".repeat(16);
const UNPAID = "e7".repeat(16);
const PERSONAL = "e8".repeat(16);
const GLOBEX_PAID = "e9".repeat(16);
const ICON_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]);
const PREVIEW_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 9, 9, 9]);
const FONT_BYTES = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 5, 5, 5]);
const OUR_ICON_LINKS = '<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png">';

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "acme-logo.png",
  icon: "acme-icon.png",
  preview: "acme-preview.jpg",
  headingFont: "acme-heading.woff2",
  bodyFont: "acme-body.woff2",
  headerImage: null,
  privacyUrl: "https://acme.test/privacy",
} satisfies Theme;

async function makeSite(name: string, origin: string, theme: Theme): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()).first<{ id: number }>();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(origin).hostname, site!.id),
    env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, ?)").bind(site!.id, JSON.stringify(theme), Date.now()),
  ]);
  return site!.id;
}

type EventSetup = { plan: string; siteId: number | null; password?: boolean; inviteOnly?: boolean; reveal?: string };

// Every event has a rose band and a logo of its own, as a host's saved brand would give it.
async function makeEvent(token: string, { plan, siteId, password = false, inviteOnly = false, reveal = "now" }: EventSetup): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id, wrapper, logo, password_hash, password_salt, invite_only, reveal_mode) VALUES (?, 'Launch party', '2026-06-01', ?, ?, ?, ?, 'rose', ?, ?, ?, ?, ?)",
  )
    .bind(HOST_EMAIL, token, Date.now(), plan, siteId, HOST_LOGO, password ? "a".repeat(64) : null, password ? "b".repeat(32) : null, inviteOnly ? 1 : 0, reveal)
    .run();
}

function get(url: string) {
  return exports.default.fetch(url, { headers: { cookie: "guest_name=Ann", accept: "text/html" }, redirect: "manual" });
}

function post(url: string, form: Record<string, string>) {
  return exports.default.fetch(url, { method: "POST", body: new URLSearchParams(form), redirect: "manual" });
}

const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const themeStyle = () => `<style>${themeCss(THEME, acmeId)}</style>`;

function expectNoSignOfUs(page: string) {
  for (const name of OUR_NAMES) expect(page).not.toContain(name);
}

let acmeId = 0;
let globexId = 0;

beforeAll(async () => {
  const acme = await makeSite("Acme", ACME, THEME);
  acmeId = acme;
  globexId = await makeSite("Globex", GLOBEX, { ...THEME, appName: "Globex Photos", icon: null, preview: null, headingFont: null, bodyFont: null, headerImage: null, privacyUrl: null });
  await env.PHOTOS.put(`sites/${acme}/acme-icon.png`, ICON_BYTES, { httpMetadata: { contentType: "image/png" } });
  await env.PHOTOS.put(`sites/${acme}/acme-preview.jpg`, PREVIEW_BYTES, { httpMetadata: { contentType: "image/jpeg" } });
  await env.PHOTOS.put(`sites/${acme}/acme-logo.png`, ICON_BYTES, { httpMetadata: { contentType: "image/png" } });
  await env.PHOTOS.put(`sites/${acme}/acme-heading.woff2`, FONT_BYTES, { httpMetadata: { contentType: "font/woff2" } });
  await env.PHOTOS.put(`sites/${acme}/acme-body.woff2`, FONT_BYTES, { httpMetadata: { contentType: "font/woff2" } });
  await makeEvent(PERSONAL, { plan: "guests_50", siteId: null });
  await makeEvent(PAID, { plan: "guests_50", siteId: acme });
  await makeEvent(LOCKED, { plan: "guests_50", siteId: acme, password: true });
  await makeEvent(INVITE_ONLY, { plan: "guests_50", siteId: acme, inviteOnly: true });
  await makeEvent(WAITING, { plan: "guests_50", siteId: acme, reveal: "never" });
  await makeEvent(UNPAID_LOCKED, { plan: "free", siteId: acme, password: true });
  await makeEvent(UNPAID, { plan: "free", siteId: acme });
  await makeEvent(PERSONAL_LOCKED, { plan: "guests_50", siteId: null, password: true });
  await makeEvent(GLOBEX_PAID, { plan: "guests_50", siteId: globexId });
});

describe("every page a guest of a paid company event sees", () => {
  it("never names us, links our address or shows our wordmark", async () => {
    const pages = [
      get(`${ACME}/e/${PAID}`),
      post(`${ACME}/e/${PAID}/name`, { name: " " }),
      get(`${ACME}/e/${PAID}/album`),
      get(`${ACME}/e/${PAID}/slideshow`),
      get(`${ACME}/e/${PAID}/manifest.webmanifest`),
      get(`${ACME}/e/${WAITING}/slideshow`),
      get(`${ACME}/e/${LOCKED}`),
      get(`${ACME}/e/${INVITE_ONLY}`),
      post(`${ACME}/e/${INVITE_ONLY}/invite-link`, { email: "ann@example.com" }),
      get(`${ACME}/e/${"0f".repeat(16)}`),
      get(`${ACME}/host`),
      get(`${ACME}/offline`),
    ];
    for (const response of await Promise.all(pages)) {
      const page = await response.text();
      expectNoSignOfUs(page);
      expect(page).toContain("Acme Photos");
    }
    expectNoSignOfUs(await (await get(`${ACME}/sw.js`)).text());
  });

  it("names the app in the tab, the link preview and the browser bar, with the company's preview image from its address", async () => {
    const page = head(await (await get(`${ACME}/e/${PAID}`)).text());
    expect(page).toContain('<meta property="og:site_name" content="Acme Photos">');
    expect(page).toContain(`<meta property="og:image" content="${ACME}/site-previews/${acmeId}/acme-preview.jpg">`);
    expect(page).toContain('<meta name="theme-color" content="#0b3d91" media="(prefers-color-scheme: light)">');
    expect(page).toContain('<meta name="theme-color" content="#ffcc00" media="(prefers-color-scheme: dark)">');
  });

  it("installs under the app's name and the theme's dark colours", async () => {
    const manifest = await (await get(`${ACME}/e/${PAID}/manifest.webmanifest`)).json<Record<string, unknown>>();
    expect(manifest).toMatchObject({ name: "Launch party · Acme Photos", short_name: "Launch party", theme_color: "#ffcc00", background_color: "#101820" });
  });

  it("shows the theme on the password screen inline, since the theme's file sits behind the password", async () => {
    const response = await get(`${ACME}/e/${LOCKED}`);
    expect(response.status).toBe(401);
    const page = head(await response.text());
    expect(page).toContain("<title>Launch party · Acme Photos</title>");
    expect(page).toContain(themeStyle());
    expect(page).not.toContain(`/e/${LOCKED}/theme/`);
    expect(page).not.toContain(ROSE_FILL);
  });

  it("names the app, never the event, on the invite-only screen and after asking for a link", async () => {
    const screen = await (await get(`${ACME}/e/${INVITE_ONLY}`)).text();
    expect(head(screen)).toContain("<title>Acme Photos</title>");
    expect(head(screen)).toContain(themeStyle());
    expect(screen).not.toContain("Launch party");
    const sent = await (await post(`${ACME}/e/${INVITE_ONLY}/invite-link`, { email: "ann@example.com" })).text();
    expect(head(sent)).toContain(themeStyle());
    expect(sent).toContain('<span class="wordmark">Acme Photos</span>');
  });

  it("asks for the invited email on the slideshow and album pages too, and keeps its own not-found page elsewhere", async () => {
    const eventPage = await (await get(`${ACME}/e/${INVITE_ONLY}`)).text();
    for (const page of ["slideshow", "album"]) expect(await (await get(`${ACME}/e/${INVITE_ONLY}/${page}`)).text()).toBe(eventPage);
    const feed = await get(`${ACME}/e/${INVITE_ONLY}/slideshow/photos`);
    expect(feed.status).toBe(404);
    expect(await feed.text()).toBe(await (await get(`${ACME}/e/${"0f".repeat(16)}/slideshow`)).text());
  });

  it("puts the theme on the album page", async () => {
    const page = head(await (await get(`${ACME}/e/${PAID}/album`)).text());
    expect(page).toContain(`/e/${PAID}/theme/`);
    expect(page).toContain('<meta property="og:site_name" content="Acme Photos">');
  });

  it("gives the slideshow and its waiting screen the theme's brand and the company's logo, never the host's", async () => {
    const slideshow = await (await get(`${ACME}/e/${PAID}/slideshow`)).text();
    expect(slideshow).toContain("<title>Launch party · Acme Photos</title>");
    expect(slideshow).toContain("--wrapper-fill: #ffcc00;");
    expect(slideshow).toContain(`src="/e/${PAID}/theme/acme-logo.png"`);
    expect(slideshow).not.toContain(ROSE_FILL);
    expect(slideshow).not.toContain(HOST_LOGO);
    const waiting = await (await get(`${ACME}/e/${WAITING}/slideshow`)).text();
    expect(waiting).toContain("<title>Launch party · Acme Photos</title>");
    expect(waiting).toContain("--wrapper: #ffcc00;");
    expect(waiting).not.toContain(ROSE_FILL);
  });

  it("shows the company's logo on the slideshow's waiting screen, join card and QR card", async () => {
    const page = await (await get(`${ACME}/e/${PAID}/slideshow`)).text();
    const logo = `<img class="logo" src="/e/${PAID}/theme/acme-logo.png" alt="">`;
    const between = (start: string, end: string) => page.slice(page.indexOf(start), page.indexOf(end));
    expect(page.split(logo)).toHaveLength(4);
    expect(page).toContain("#empty, #join { border-top: 6px solid var(--wrapper-fill); }");
    expect(between('<div id="empty"', 'id="highlights-fallback"')).toContain(logo);
    expect(between('<div id="join"', 'id="card"')).toContain(logo);
    expect(between('<div id="card"', 'id="controls"')).toContain(logo);
  });

  it("gives the slideshow and its waiting screen the theme's dark colours, corners and fonts, with text only on the surfaces it was checked on", async () => {
    const card = mixColours("#101820", "#f2f2f2", 0.1);
    const pill = mixColours("#101820", "#f2f2f2", 0.16);
    const slideshow = await (await get(`${ACME}/e/${PAID}/slideshow`)).text();
    expect(slideshow).toContain(`src: url("/site-fonts/${acmeId}/acme-body.woff2") format("woff2")`);
    expect(slideshow).toContain('html, body, #empty, #card { background: #101820; color: #f2f2f2; font-family: "Company Body", "Albert Sans"');
    expect(slideshow).toContain('#empty .name, #join .name, #card .name, main .name { font-family: "Company Heading", "Alumni Sans"');
    expect(slideshow).toContain("#empty .waiting, #frame-counter, main .hint { color: #b8b8b8; }");
    expect(slideshow).toContain(`#join { background: ${card}; border-radius: 28px; }`);
    expect(slideshow).toContain("#empty .qr, #join .qr, #card .qr, main .qr { border-radius: 16px; }");
    expect(slideshow).toContain(`#credit, #highlights-fallback, #controls button, #controls a, #controls select, #exit { color: #f2f2f2; background: ${pill};`);
    const waiting = await (await get(`${ACME}/e/${WAITING}/slideshow`)).text();
    expect(waiting).toContain("html, body, #empty, #card { background: #101820; color: #f2f2f2;");
    expect(waiting).toContain(`#exit { color: #f2f2f2; background: ${pill};`);
    const personal = await (await get(`${MAIN}/e/${PERSONAL}/slideshow`)).text();
    expect(personal).toContain("#join { display: flex;");
    expect(personal).not.toContain("border-top: 6px solid");
    expect(personal).not.toContain("#empty, #card {");
  });

  it("shows a not-found page in the company's theme with no link to a home page it doesn't have", async () => {
    for (const path of [`/e/${"0f".repeat(16)}`, "/host", "/pricing"]) {
      const response = await get(`${ACME}${path}`);
      expect(response.status).toBe(404);
      expect(response.headers.get("x-frame-options")).toBe("DENY");
      expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
      const page = await response.text();
      expect(page).toContain("Link not working");
      expect(page).toContain(themeStyle());
      expect(page).toContain('<span class="wordmark">Acme Photos</span>');
      expect(page).not.toContain('href="/"');
    }
  });

  it("keeps an offline page in the company's theme, saved by its service worker under its own cache name", async () => {
    const offline = await (await get(`${ACME}/offline`)).text();
    expect(offline).toContain("You’re offline");
    expect(offline).toContain(themeStyle());
    const cacheName = (script: string) => script.slice(0, script.indexOf(";"));
    const [companyWorker, mainWorker] = await Promise.all([get(`${ACME}/sw.js`), get(`${MAIN}/sw.js`)]);
    expect(cacheName(await companyWorker.text())).not.toBe(cacheName(await mainWorker.text()));
  });
});

describe("privacy and terms on a company's address", () => {
  it("wear the company's theme, name its app and say plainly that we store the photos for it", async () => {
    for (const path of ["/privacy", "/terms"]) {
      const response = await get(`${ACME}${path}`);
      expect(response.status).toBe(200);
      const page = await response.text();
      expect(head(page)).toContain(themeStyle());
      expect(head(page)).toMatch(/<title>(Privacy|Terms) – Acme Photos<\/title>/);
      expect(page).toContain(`everyone.camera stores the photos on this site on behalf of Acme. To reach us, email <a href="mailto:${EMAIL_FROM}">${EMAIL_FROM}</a>.`);
      expect(page).toContain('You can also read <a href="https://acme.test/privacy">Acme’s own privacy policy</a>.');
      expect(page).toContain('<span class="wordmark">Acme Photos</span>');
      expect(page).not.toContain('href="/pricing"');
      for (const ours of ["site-menu", "/gift", "/organisers", "/login"]) expect(page, `${ours} on ${path}`).not.toContain(ours);
    }
  });

  it("leave out the company's privacy link when its theme has none", async () => {
    const page = await (await get(`${GLOBEX}/privacy`)).text();
    expect(page).toContain("on behalf of Globex.");
    expect(page).not.toContain("Globex’s own privacy policy");
  });
});

describe("pages that keep our own look", () => {
  it("the main site's privacy, terms, not-found and offline pages", async () => {
    for (const path of ["/privacy", "/terms"]) {
      const page = await (await get(`${MAIN}${path}`)).text();
      expect(page).toContain("– everyone.camera</title>");
      expect(page).toContain('href="/pricing"');
      expect(page).not.toContain("on behalf of");
    }
    for (const path of ["/nowhere", "/offline"]) {
      const page = await (await get(`${MAIN}${path}`)).text();
      expect(page).toContain('<a class="wordmark" href="/">');
      expect(page).toContain('<a class="home" href="/">');
    }
  });

  it("the password screens of an unpaid company event and a personal event", async () => {
    for (const [origin, token] of [
      [ACME, UNPAID_LOCKED],
      [MAIN, PERSONAL_LOCKED],
    ] as const) {
      const page = head(await (await get(`${origin}/e/${token}`)).text());
      expect(page).toContain("<title>Launch party</title>");
      expect(page).not.toContain("<style>html:root { color-scheme");
      expect(page).not.toContain("og:site_name");
    }
  });

  it("an unpaid company event's manifest keeps the app's colours, never the host's", async () => {
    const manifest = await (await get(`${ACME}/e/${UNPAID}/manifest.webmanifest`)).json<Record<string, unknown>>();
    expect(manifest).toMatchObject({ name: "Launch party", theme_color: "#0f0f0f", background_color: "#0f0f0f" });
  });
});

describe("the company's app icon", () => {
  const companyIcon = () => `/site-icons/${acmeId}/acme-icon.png`;
  const companyIconLinks = () => `<link rel="icon" href="${companyIcon()}" type="image/png"><link rel="apple-touch-icon" href="${companyIcon()}">`;

  it("takes the place of ours on every page a guest of a paid company event sees", async () => {
    const pages = [
      get(`${ACME}/e/${PAID}`),
      post(`${ACME}/e/${PAID}/name`, { name: " " }),
      get(`${ACME}/e/${PAID}/album`),
      get(`${ACME}/e/${PAID}/slideshow`),
      get(`${ACME}/e/${WAITING}/slideshow`),
      get(`${ACME}/e/${LOCKED}`),
      get(`${ACME}/e/${INVITE_ONLY}`),
      post(`${ACME}/e/${INVITE_ONLY}/invite-link`, { email: "ann@example.com" }),
      get(`${ACME}/e/${"0f".repeat(16)}`),
      get(`${ACME}/offline`),
      get(`${ACME}/privacy`),
      get(`${ACME}/terms`),
    ];
    for (const response of await Promise.all(pages)) {
      const page = head(await response.text());
      expect(page).toContain(companyIconLinks());
      expect(page).not.toContain("/icon.svg");
      expect(page).not.toContain("/icon-180.png");
    }
  });

  it("is the only icon in a paid company event's manifest", async () => {
    const manifest = await (await get(`${ACME}/e/${PAID}/manifest.webmanifest`)).json<{ icons: unknown[] }>();
    expect(manifest.icons).toEqual([{ src: companyIcon(), sizes: "512x512", type: "image/png" }]);
  });

  it("is not on an unpaid company event, an event on the main site, or a company with no icon", async () => {
    const pages = [get(`${ACME}/e/${UNPAID}`), get(`${ACME}/e/${UNPAID_LOCKED}`), get(`${MAIN}/e/${PERSONAL}`), get(`${MAIN}/privacy`), get(`${GLOBEX}/privacy`)];
    for (const response of await Promise.all(pages)) {
      const page = head(await response.text());
      expect(page).toContain(OUR_ICON_LINKS);
      expect(page).not.toContain("/site-icons/");
    }
    for (const url of [`${ACME}/e/${UNPAID}/manifest.webmanifest`, `${MAIN}/e/${PERSONAL}/manifest.webmanifest`]) {
      const manifest = await (await get(url)).json<{ icons: { src: string }[] }>();
      expect(manifest.icons.map((icon) => icon.src)).toEqual(["/icon.svg", "/icon-180.png", "/icon-512.png", "/icon-512.png"]);
    }
  });

  it("is served on the company's address and ours, for a year, and never on another company's", async () => {
    for (const origin of [ACME, MAIN]) {
      const response = await get(`${origin}${companyIcon()}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(ICON_BYTES);
    }
    expect((await get(`${GLOBEX}${companyIcon()}`)).status).toBe(404);
  });

  it("serves only the live theme's icon file, not other files the site keeps", async () => {
    expect((await get(`${ACME}/site-icons/${acmeId}/acme-logo.png`)).status).toBe(404);
    expect((await get(`${ACME}/site-icons/${acmeId}/other-icon.png`)).status).toBe(404);
    expect((await get(`${MAIN}/site-icons/${globexId}/acme-icon.png`)).status).toBe(404);
  });
});

describe("a paid company event with an image header", () => {
  const HOOLI = "https://photos.hooli.test";
  const IMAGE_HEADER = "f6".repeat(16);
  let hooliId = 0;

  beforeAll(async () => {
    hooliId = await makeSite("Hooli", HOOLI, { ...THEME, appName: "Hooli Photos", header: "image", headerImage: "hooli-header.png" });
    await env.PHOTOS.put(`sites/${hooliId}/hooli-header.png`, ICON_BYTES, { httpMetadata: { contentType: "image/png" } });
    await makeEvent(IMAGE_HEADER, { plan: "guests_50", siteId: hooliId });
  });

  it("lays the header image under the brand colour, served under the company's site path and nowhere else", async () => {
    const page = await (await get(`${HOOLI}/e/${IMAGE_HEADER}`)).text();
    const stylesheet = page.match(/<link rel="stylesheet" href="(\/e\/[0-9a-f]+\/theme\/[0-9a-f]+\.css)">/)?.[1];
    const css = await (await get(`${HOOLI}${stylesheet}`)).text();
    expect(css).toContain(`url("/site-headers/${hooliId}/hooli-header.png") center / cover no-repeat;`);
    const response = await get(`${HOOLI}/site-headers/${hooliId}/hooli-header.png`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(ICON_BYTES);
    expect((await get(`${ACME}/site-headers/${hooliId}/hooli-header.png`)).status).toBe(404);
    expect((await get(`${HOOLI}/site-icons/${hooliId}/hooli-header.png`)).status).toBe(404);
  });
});

describe("the company's fonts", () => {
  const headingFont = () => `/site-fonts/${acmeId}/acme-heading.woff2`;

  it("are declared in the theme on its guest pages, including the screens before a guest gets in", async () => {
    const locked = await (await get(`${ACME}/e/${LOCKED}`)).text();
    expect(head(locked)).toContain(`src: url("${headingFont()}") format("woff2")`);
    expect(head(locked)).toContain(`src: url("/site-fonts/${acmeId}/acme-body.woff2") format("woff2")`);
  });

  it("are served on the company's address and ours, for a year, and never on another company's", async () => {
    for (const origin of [ACME, MAIN]) {
      const response = await get(`${origin}${headingFont()}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("font/woff2");
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(FONT_BYTES);
    }
    expect((await get(`${GLOBEX}${headingFont()}`)).status).toBe(404);
  });

  it("serves only the live theme's fonts, not its other files", async () => {
    expect((await get(`${ACME}/site-fonts/${acmeId}/acme-icon.png`)).status).toBe(404);
    expect((await get(`${ACME}/site-fonts/${acmeId}/other.woff2`)).status).toBe(404);
    expect((await get(`${ACME}/site-icons/${acmeId}/acme-heading.woff2`)).status).toBe(404);
  });
});

describe("the company's link preview image", () => {
  const companyPreview = () => `${ACME}/site-previews/${acmeId}/acme-preview.jpg`;
  const imageOf = (page: string) => /<meta property="og:image" content="([^"]*)">/.exec(page)?.[1] ?? null;

  it("is the image in the link preview of every page a guest of a paid company event reaches by link", async () => {
    const pages = [get(`${ACME}/e/${PAID}`), get(`${ACME}/e/${PAID}/album`), get(`${ACME}/e/${LOCKED}`), get(`${ACME}/e/${INVITE_ONLY}`)];
    for (const response of await Promise.all(pages)) {
      const page = head(await response.text());
      expect(imageOf(page)).toBe(companyPreview());
      expect(page).toContain(`<meta name="twitter:image" content="${companyPreview()}">`);
      expect(page).toContain('<meta name="twitter:card" content="summary_large_image">');
    }
  });

  it("is served on the company's address and ours, for a year, and never on another company's", async () => {
    for (const origin of [ACME, MAIN]) {
      const response = await get(`${origin}/site-previews/${acmeId}/acme-preview.jpg`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/jpeg");
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PREVIEW_BYTES);
    }
    expect((await get(`${GLOBEX}/site-previews/${acmeId}/acme-preview.jpg`)).status).toBe(404);
  });

  it("serves only the live theme's preview file, not the icon or logo the site keeps", async () => {
    expect((await get(`${ACME}/site-previews/${acmeId}/acme-icon.png`)).status).toBe(404);
    expect((await get(`${ACME}/site-previews/${acmeId}/acme-logo.png`)).status).toBe(404);
    expect((await get(`${ACME}/site-icons/${acmeId}/acme-preview.jpg`)).status).toBe(404);
  });

  it("leaves the preview with no image, rather than ours, when the company has none", async () => {
    const response = await get(`${GLOBEX}/e/${GLOBEX_PAID}`);
    expect(response.status).toBe(200);
    const page = head(await response.text());
    expect(page).toContain('<meta property="og:site_name" content="Globex Photos">');
    expect(page).not.toContain("og:image");
    expect(page).not.toContain("twitter:image");
    expect(page).not.toContain("/preview.png");
    expect(page).toContain('<meta name="twitter:card" content="summary">');
  });

  it("never comes back as our image when a company's address is asked for ours", async () => {
    for (const origin of [ACME, GLOBEX]) {
      const response = await get(`${origin}/preview.png`);
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).not.toBe("image/png");
    }
  });

  it("keeps our image on main-site events and unpaid company events", async () => {
    expect(imageOf(head(await (await get(`${MAIN}/e/${PERSONAL}`)).text()))).toBe(`${SITE_ORIGIN}/preview.png`);
    expect(imageOf(head(await (await get(`${ACME}/e/${UNPAID}`)).text()))).toBe(`${SITE_ORIGIN}/preview.png`);
    expect((await get(`${MAIN}/preview.png`)).status).toBe(200);
  });
});
