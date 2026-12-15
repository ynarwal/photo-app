import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host of a paid event adds a logo and guests see it in the band", async ({ browser }) => {
  const email = `logo-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Logo ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const shareToken = new URL(link).pathname.split("/")[2]!;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${shareToken}'`);
  await host.reload();

  await expect(host.locator("#logo-change .value")).toHaveText("None");
  await host.locator("#logo-change").click();
  await host.locator("#logo-sheet input[type=file]").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: PNG }]);
  await host.getByRole("button", { name: "Add logo" }).click();
  await expect(host.locator("#logo-change .value")).toHaveText("Added");

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await joinAs(guest, "Cleo");
  const logo = guest.locator("#top .band-logo");
  await expect(logo).toHaveAttribute("src", new RegExp(`^/e/${shareToken}/logo/[0-9a-f]{32}$`));
  await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(guest.locator("#top h1")).toHaveText(`Logo ${RUN}`);

  const src = (await logo.getAttribute("src"))!;
  const stranger = await browser.newContext();
  const refused = await stranger.request.get(new URL(src.replace(shareToken, randomBytes(16).toString("hex")), BASE_URL).href);
  expect(refused.status()).toBe(404);
});
