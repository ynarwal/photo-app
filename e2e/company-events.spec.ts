import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { devices, expect, test, type Browser, type Page, type Playwright } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const COMPANY = `Acme ${RUN}`;
const ANN = `company-ann-${RUN}@example.com`;
const BOB = `company-bob-${RUN}@example.com`;
const DAN = `company-dan-${RUN}@example.com`;

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${expiresAt})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

function addCompany() {
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${COMPANY}', 0)`);
  const found = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${COMPANY}'`));
  const siteId = found[0].results[0].id as number;
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos-${RUN}.acme.test', ${siteId}, 1);
     INSERT INTO site_members (site_id, email, created_at) VALUES (${siteId}, '${ANN}', 0), (${siteId}, '${BOB}', 0)`,
  );
}

async function fillNewEvent(host: Page, name: string) {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
}

test("a company member picks the company or a personal event, and other members manage only the company's", async ({ browser }) => {
  addCompany();
  const ann = await signedInHost(browser, ANN);
  const bob = await signedInHost(browser, BOB);
  const companyEvent = `Company launch ${RUN}`;
  const personalEvent = `Ann's birthday ${RUN}`;

  await fillNewEvent(ann, companyEvent);
  const whose = ann.getByRole("group", { name: "Whose event is it?" });
  await expect(whose.getByRole("radio", { name: new RegExp(`^${COMPANY}`) })).toBeChecked();
  await expect(whose.getByRole("radio", { name: /^Personal/ })).not.toBeChecked();
  await ann.getByRole("button", { name: "Create event" }).click();
  await expect(ann).toHaveURL(/\/host\/events\/\d+$/);
  const companyPath = new URL(ann.url()).pathname;

  await fillNewEvent(ann, personalEvent);
  await ann.getByRole("group", { name: "Whose event is it?" }).getByRole("radio", { name: /^Personal/ }).check();
  await ann.getByRole("button", { name: "Create event" }).click();
  await expect(ann).toHaveURL(/\/host\/events\/\d+$/);
  const personalPath = new URL(ann.url()).pathname;

  await bob.goto("/host");
  await expect(bob.getByText(companyEvent)).toBeVisible();
  await expect(bob.getByText(personalEvent)).toHaveCount(0);
  await bob.goto(companyPath);
  await expect(bob.getByRole("heading", { name: companyEvent })).toBeVisible();
  expect((await bob.request.get(personalPath)).status()).toBe(404);
});

test("a paid company event's guest page and manifest use the company's app icon", async ({ browser }) => {
  const iconCompany = `Initech ${RUN}`;
  const icon = `icon-${RUN}.png`;
  const theme = {
    appName: "Initech Photos",
    colours: {
      light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
      dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
    },
    corners: "soft",
    header: "rule",
    logo: null,
    icon,
  };
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${iconCompany}', 0)`);
  const siteId = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${iconCompany}'`))[0].results[0].id as number;
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos-${RUN}.initech.test', ${siteId}, 1);
     INSERT INTO site_members (site_id, email, created_at) VALUES (${siteId}, '${ANN}', 0);
     INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (${siteId}, 1, '${JSON.stringify(theme)}', 0);
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${ANN}', 'Initech launch', '2027-01-15', '${token}', ${Date.now()}, 'guests_50', ${siteId})`,
  );
  // A member previews the guest page on our address, which the company's address would show its guests.
  const ann = await signedInHost(browser, ANN);
  await ann.goto(`/e/${token}`);
  const iconUrl = `/site-icons/${siteId}/${icon}`;
  await expect(ann.locator('link[rel="icon"]')).toHaveAttribute("href", iconUrl);
  await expect(ann.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", iconUrl);
  const manifest = await (await ann.request.get(`/e/${token}/manifest.webmanifest`)).json();
  expect(manifest.icons).toEqual([{ src: iconUrl, sizes: "512x512", type: "image/png" }]);
});

test("a paid company event's link preview shows the company's image from its own address", async ({ browser }) => {
  const previewCompany = `Vandelay ${RUN}`;
  const preview = `preview-${RUN}.jpg`;
  const hostname = `photos-${RUN}.vandelay.test`;
  const theme = {
    appName: "Vandelay Photos",
    colours: {
      light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
      dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
    },
    corners: "soft",
    header: "rule",
    logo: null,
    preview,
  };
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${previewCompany}', 0)`);
  const siteId = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${previewCompany}'`))[0].results[0].id as number;
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('${hostname}', ${siteId}, 1);
     INSERT INTO site_members (site_id, email, created_at) VALUES (${siteId}, '${ANN}', 0);
     INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (${siteId}, 1, '${JSON.stringify(theme)}', 0);
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${ANN}', 'Vandelay launch', '2027-01-15', '${token}', ${Date.now()}, 'guests_50', ${siteId})`,
  );
  // A member previews the guest page on our address, which the company's address would show its guests.
  const ann = await signedInHost(browser, ANN);
  await ann.goto(`/e/${token}`);
  const image = `https://${hostname}/site-previews/${siteId}/${preview}`;
  await expect(ann.locator('meta[property="og:image"]')).toHaveAttribute("content", image);
  await expect(ann.locator('meta[name="twitter:image"]')).toHaveAttribute("content", image);
  await expect(ann.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Vandelay Photos");
});

// The company's address resolves to the test server, and the font files stand in for the ones the setup script uploads.
async function companyAddressPage(playwright: Playwright, hostname: string, fontRequests: string[]): Promise<{ page: Page; close: () => Promise<void> }> {
  const companyBrowser = await playwright.chromium.launch({ args: [`--host-resolver-rules=MAP ${hostname} 127.0.0.1`] });
  const context = await companyBrowser.newContext({ ...devices["Pixel 7"] });
  await context.addCookies([{ name: "guest_name", value: "Ann", url: `http://${hostname}` }]);
  await context.route("**/site-fonts/**", (route) => {
    fontRequests.push(route.request().url());
    return route.fulfill({ body: readFileSync("fonts/jetbrains-mono-500.woff2"), contentType: "font/woff2" });
  });
  return { page: await context.newPage(), close: () => companyBrowser.close() };
}

// The font a rendered element's text uses first, once the page's fonts have loaded.
async function fontIn(page: Page, selector: string): Promise<{ family: string; isLoaded: boolean }> {
  return page.evaluate(async (sel) => {
    await document.fonts.ready;
    const family = getComputedStyle(document.querySelector(sel)!).fontFamily.split(",")[0]!.trim().replaceAll('"', "");
    const isLoaded = [...document.fonts].some((face) => face.family.replaceAll('"', "") === family && face.status === "loaded");
    return { family, isLoaded };
  }, selector);
}

test("a paid company event's pages load the company's fonts from its address, and unpaid and main-site events keep ours", async ({ browser, playwright }) => {
  const fontCompany = `Hooli ${RUN}`;
  const hostname = `photos-${RUN}.hooli.test`;
  const headingFont = `heading-${RUN}.woff2`;
  const bodyFont = `body-${RUN}.woff2`;
  const theme = {
    appName: "Hooli Photos",
    colours: {
      light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
      dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
    },
    corners: "soft",
    header: "rule",
    logo: null,
    headingFont,
    bodyFont,
  };
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${fontCompany}', 0)`);
  const siteId = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${fontCompany}'`))[0].results[0].id as number;
  const paid = randomBytes(16).toString("hex");
  const unpaid = randomBytes(16).toString("hex");
  const personal = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('${hostname}', ${siteId}, 1);
     INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (${siteId}, 1, '${JSON.stringify(theme)}', 0);
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${ANN}', 'Hooli launch', '2027-01-15', '${paid}', ${Date.now()}, 'guests_50', ${siteId});
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${ANN}', 'Hooli picnic', '2027-01-15', '${unpaid}', ${Date.now()}, 'free', ${siteId});
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${ANN}', 'Ann at home', '2027-01-15', '${personal}', ${Date.now()}, 'guests_50', NULL)`,
  );
  const origin = `http://${hostname}:${new URL(BASE_URL).port}`;
  const fontRequests: string[] = [];
  const company = await companyAddressPage(playwright, hostname, fontRequests);
  const { page } = company;
  const heading = { family: "Site Heading", isLoaded: true };
  const body = { family: "Site Body", isLoaded: true };

  await page.goto(`${origin}/e/${paid}`);
  await expect(page.getByRole("heading", { name: "Hooli launch" })).toBeVisible();
  expect(await fontIn(page, "#top h1")).toEqual(heading);
  expect(await fontIn(page, "body")).toEqual(body);

  await page.goto(`${origin}/e/${paid}/slideshow`);
  await expect(page.locator("#empty .name")).toBeVisible();
  expect(await fontIn(page, "#empty .name")).toEqual(heading);
  expect(await fontIn(page, "#empty .first")).toEqual(body);

  await page.goto(`${origin}/privacy`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await fontIn(page, "h1")).toEqual(heading);
  expect(await fontIn(page, "main p")).toEqual(body);

  await page.goto(`${origin}/e/${"0f".repeat(16)}`);
  await expect(page.getByRole("heading", { name: "Link not working" })).toBeVisible();
  expect(await fontIn(page, "h1")).toEqual(heading);
  expect(await fontIn(page, "main p")).toEqual(body);

  expect(new Set(fontRequests)).toEqual(new Set([`${origin}/site-fonts/${siteId}/${headingFont}`, `${origin}/site-fonts/${siteId}/${bodyFont}`]));

  fontRequests.length = 0;
  await page.goto(`${origin}/e/${unpaid}`);
  await expect(page.getByRole("heading", { name: "Hooli picnic" })).toBeVisible();
  expect((await fontIn(page, "body")).family).toBe("Albert Sans");
  expect(fontRequests).toEqual([]);
  await company.close();

  const guest = await browser.newPage();
  await guest.context().addCookies([{ name: "guest_name", value: "Ann", url: BASE_URL }]);
  await guest.goto(`/e/${personal}`);
  await expect(guest.getByRole("heading", { name: "Ann at home" })).toBeVisible();
  expect((await fontIn(guest, "body")).family).toBe("Albert Sans");
  expect((await fontIn(guest, "#top h1")).family).toBe("Albert Sans");
});

test("a host in no company sees the create form as before", async ({ browser }) => {
  const dan = await signedInHost(browser, DAN);
  await fillNewEvent(dan, `Dan's party ${RUN}`);
  await expect(dan.getByRole("group", { name: "Who can add photos?" })).toBeVisible();
  await expect(dan.getByRole("group", { name: "Whose event is it?" })).toHaveCount(0);
  await expect(dan.getByRole("radio", { name: /^Personal/ })).toHaveCount(0);
});
