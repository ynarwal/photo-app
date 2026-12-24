import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { ADMIN_EMAIL, BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const COMPANY = `Hooli ${RUN}`;

async function signInAsAdmin(page: Page) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${ADMIN_EMAIL}', ${Date.now() + 60 * 60 * 1000})`);
  await page.context().addCookies([{ name: "session", value: token, url: BASE_URL }]);
}

function liveTheme(): { appName: string; colours: { light: { brand: string } } } {
  const saved = JSON.parse(runSql(`SELECT theme FROM site_themes JOIN sites ON sites.id = site_id WHERE name = '${COMPANY}' ORDER BY version DESC LIMIT 1`));
  return JSON.parse(saved[0].results[0].theme);
}

test("the owner adds a company, sees its look change while editing, and publishes it", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin");
  await page.getByLabel("Company name").fill(COMPANY);
  await page.getByLabel("Web address").fill(`photos-${RUN}.hooli.test`);
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByRole("heading", { level: 1, name: COMPANY })).toBeVisible();
  await expect(page.getByText("Company created")).toBeVisible();

  const header = page.locator('.mock[data-mode="light"] .top');
  await page.locator('[name="light.brand"]').fill("#0b3d91");
  await expect(header).toHaveCSS("background-color", "rgb(11, 61, 145)");
  await expect(page.locator('[data-colour="light.brand"]')).toHaveValue("#0b3d91");

  await page.locator('[name="light.onBrand"]').fill("#0b3d90");
  await expect(page.locator("#theme-errors")).toContainText("onBrand #0b3d90 on brand #0b3d91");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.locator("#theme-errors")).toBeFocused();

  await page.locator('[name="light.onBrand"]').fill("#ffffff");
  await expect(page.locator("#theme-errors li")).toHaveCount(0);
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published. Guests see it now")).toBeVisible();
  await expect(page.getByText("Version 1")).toBeVisible();
  expect(liveTheme()).toMatchObject({ appName: COMPANY, colours: { light: { brand: "#0b3d91" } } });
});

test("the owner is asked before a member is removed", async ({ page }) => {
  const name = `Pied Piper ${RUN}`;
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${name}', 0)`);
  runSql(`INSERT INTO site_members (site_id, email, created_at) SELECT id, 'jared-${RUN}@example.com', 0 FROM sites WHERE name = '${name}'`);
  await signInAsAdmin(page);
  await page.goto("/admin");
  await page.getByRole("link", { name: new RegExp(name) }).click();

  const remove = page.getByRole("button", { name: `Remove jared-${RUN}@example.com` });
  const sheet = page.getByRole("dialog", { name: `Remove jared-${RUN}@example.com?` });
  await remove.click();
  await expect(sheet.getByRole("button", { name: "Cancel" })).toBeFocused();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeVisible();

  await remove.click();
  await sheet.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Member removed")).toBeVisible();
  await expect(remove).toHaveCount(0);
});
