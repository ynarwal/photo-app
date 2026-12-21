import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a guest reports a photo and the host deletes it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'report-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Report party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await cleo.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(cleo.locator("#grid figure")).toHaveCount(1);
  const photoId = await cleo.locator("#grid button.open").getAttribute("data-id");
  await cleo.locator("#grid button.open").click();
  await expect(cleo.locator("#report")).toBeHidden();

  const dan = await (await browser.newContext()).newPage();
  await dan.goto(path);
  await joinAs(dan, "Dan");
  await expect(dan.locator("#grid figure")).toHaveCount(1);
  await dan.locator("#grid button.open").click();
  await dan.getByRole("button", { name: "Report to host" }).click();
  await expect(dan.getByRole("button", { name: "Reported" })).toBeDisabled();
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(200);

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await host.getByRole("button", { name: "Delete photo by Cleo" }).click();
  const confirm = host.locator("#review-delete-sheet");
  await expect(confirm).toBeVisible();
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await confirm.getByRole("button", { name: "Delete photo", exact: true }).click();
  await expect(host.getByRole("heading", { name: /Reported by guests/ })).toHaveCount(0);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
});
