import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a pending photo is hidden from other guests until the host approves it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'approve-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Approval party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;
  await host.getByRole("button", { name: /^Approve photos first/ }).click();
  await host.getByRole("switch", { name: "Approve photos before guests see them" }).check();
  await expect(host.getByRole("switch", { name: "Approve photos before guests see them" })).toBeChecked();
  await expect(host.getByRole("button", { name: /^Approve photos first/ })).toContainText("On");
  await host.keyboard.press("Escape");

  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await cleo.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(cleo.locator("#grid figure")).toHaveCount(1);
  await expect(cleo.getByRole("img", { name: "Waiting for the host" })).toBeVisible();
  const photoId = await cleo.locator("#grid button.open").getAttribute("data-id");

  const dan = await (await browser.newContext()).newPage();
  await dan.goto(path);
  await joinAs(dan, "Dan");
  await expect(dan.locator("#grid figure")).toHaveCount(0);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
  expect((await dan.request.get(`${path}/photos/${photoId}/original`)).status()).toBe(404);

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "To review (1)" })).toBeVisible();
  await host.getByRole("button", { name: "Delete photo by Cleo" }).click();
  const confirm = host.locator("#review-delete-sheet");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(host.getByRole("heading", { name: "To review (1)" })).toBeVisible();
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
  await host.getByRole("button", { name: "View photo by Cleo" }).click();
  const sheet = host.locator("#review-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Photo by Cleo" })).toBeVisible();
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(host.getByRole("heading", { name: /To review/ })).toHaveCount(0);

  await dan.reload();
  await expect(dan.locator("#grid figure")).toHaveCount(1);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(200);
});
