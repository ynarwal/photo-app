import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent, signedInPage } from "./host-event";
import { goToHostPage } from "./host-pages";

test("a host makes an event that runs for several days, and a guest sees both days", async ({ browser }) => {
  const host = await signedInPage(browser, `event-days-${randomBytes(3).toString("hex")}@example.com`);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill("Lake weekend");
  await host.getByLabel("Date").fill("2027-03-12");
  await host.getByLabel("Ends on (optional)").fill("2027-03-11");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host.locator("#end-date-error")).toHaveText("The event can’t end before it starts.");
  await expect(host.getByLabel("Date")).toHaveValue("2027-03-12");

  await host.getByLabel("Ends on (optional)").fill("2027-03-14");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".dateline")).toContainText("12 to 14 Mar");

  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const guest = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.locator("#dateline")).toContainText("12 to 14 Mar");
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await host.goto("/host");
  await expect(host.locator(".row-wrap")).toContainText("12 to 14 Mar");
});

test("a host adds a last day to an event and takes it away again", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Long party", settings: "event_date = '2027-01-15'" });
  const guest = await (await browser.newContext()).newPage();
  await host.goto(`/host/events/${id}`);
  await goToHostPage(host, "Settings");
  const details = host.locator("#details-sheet");

  await host.getByRole("button", { name: /^Name and date/ }).click();
  await details.getByLabel("Ends on (optional)").fill("2027-02-02");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toContainText("The event can end up to 14 days after it starts.");
  await details.getByLabel("Ends on (optional)").fill("2027-01-17");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator(".dateline")).toContainText("15 to 17 Jan");
  await guest.goto(path);
  await expect(guest.locator("#dateline")).toContainText("15 to 17 Jan");

  await host.getByRole("button", { name: /^Name and date/ }).click();
  await expect(details.getByLabel("Ends on (optional)")).toHaveValue("2027-01-17");
  await details.getByLabel("Ends on (optional)").fill("");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator(".dateline")).toContainText("Fri 15 Jan");
  await guest.reload();
  await expect(guest.locator("#dateline")).toContainText("Fri 15 Jan");
});
