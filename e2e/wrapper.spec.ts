import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const ROSE = "rgb(194, 51, 95)";

test("a host picks Rose and the guest band follows, while the unknown link stays plain", async ({ browser }) => {
  const email = `wrapper-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Wrapper ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  const eventId = new URL(host.url()).pathname.split("/").pop();

  // A new event is free, and the colour comes with a paid plan.
  await goToHostPage(host, "Guest page");
  await host.locator("#wrapper-change").click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  await expect(host.locator("#upgrade-sheet")).toContainText("branding (your colour and a logo)");
  await expect(host.locator("#wrapper-sheet")).toHaveCount(0);
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${eventId}`);
  await host.reload();

  await goToHostPage(host, "Guest page");
  await expect(host.locator("#wrapper-name")).toHaveText("Cobalt");
  await host.locator("#wrapper-change").click();
  await host.getByRole("button", { name: "Rose" }).click();
  await expect(host.locator("#wrapper-name")).toHaveText("Rose");
  await expect(host.locator("#wrapper-sheet")).not.toBeVisible();

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await joinAs(guest, "Cleo");
  await expect(guest.locator("#top")).toHaveCSS("border-top-color", ROSE);

  const unknown = await guest.goto(`/e/${randomBytes(16).toString("hex")}`);
  expect(unknown?.status()).toBe(404);
  await expect(guest.locator(".band")).not.toHaveCSS("background-color", ROSE);
});
