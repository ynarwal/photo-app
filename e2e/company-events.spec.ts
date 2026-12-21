import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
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

test("a host in no company sees the create form as before", async ({ browser }) => {
  const dan = await signedInHost(browser, DAN);
  await fillNewEvent(dan, `Dan's party ${RUN}`);
  await expect(dan.getByRole("group", { name: "Who can add photos?" })).toBeVisible();
  await expect(dan.getByRole("group", { name: "Whose event is it?" })).toHaveCount(0);
  await expect(dan.getByRole("radio", { name: /^Personal/ })).toHaveCount(0);
});
