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
  await expect(host).toHaveURL(/\/host\/new$/);
  expect(await host.getByLabel("Ends on (optional)").evaluate((el) => (el as HTMLInputElement).validity.rangeUnderflow)).toBe(true);

  const refused = await host.request.post("/host", { form: { name: "Lake weekend", date: "2027-03-12", end_date: "2027-03-11" } });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).toContain("The event can’t end before it starts.");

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
  await expect(details).toBeVisible();
  expect(await details.getByLabel("Ends on (optional)").evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true);

  const refused = await host.request.post(`/host/events/${id}/details`, { form: { name: "Long party", date: "2027-01-15", end_date: "2027-02-02" } });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).toBe("The event can end up to 14 days after it starts.");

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

test("the end date picker offers only the days from the event date to 14 days after it", async ({ browser }) => {
  const host = await signedInPage(browser, `end-range-${randomBytes(3).toString("hex")}@example.com`);
  await host.goto("/host/new");
  const endsOn = host.getByLabel("Ends on (optional)");
  await host.getByLabel("Date").fill("2027-06-10");
  await expect(endsOn).toHaveAttribute("min", "2027-06-10");
  await expect(endsOn).toHaveAttribute("max", "2027-06-24");
  await host.getByLabel("Date").fill("2027-06-20");
  await expect(endsOn).toHaveAttribute("min", "2027-06-20");
  await expect(endsOn).toHaveAttribute("max", "2027-07-04");

  const event = await hostEvent(browser, { name: "Range party", settings: "event_date = '2027-06-10'" });
  await event.host.goto(`/host/events/${event.id}`);
  await goToHostPage(event.host, "Settings");
  await event.host.getByRole("button", { name: /^Name and date/ }).click();
  const details = event.host.locator("#details-sheet");
  const detailsEnd = details.getByLabel("Ends on (optional)");
  await expect(detailsEnd).toHaveAttribute("min", "2027-06-10");
  await expect(detailsEnd).toHaveAttribute("max", "2027-06-24");
  await details.getByLabel("Date").fill("2027-06-20");
  await expect(detailsEnd).toHaveAttribute("min", "2027-06-20");
  await expect(detailsEnd).toHaveAttribute("max", "2027-07-04");
});
