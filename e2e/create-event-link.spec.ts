import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 390, height: 844 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

test("a guest who has added a photo can go on to create their own event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'link-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const hostContext = await browser.newContext({ viewport: VIEWPORT });
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Link party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();

  const nav = host.getByRole("navigation", { name: "Event pages" });
  for (const name of ["Share", "Look", "Settings", "Stats"]) await expect(nav.getByRole("link", { name, exact: true })).toBeInViewport({ ratio: 1 });
  await expect(host.getByRole("heading", { name: "Share with guests" })).toBeInViewport();

  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const guestContext = await browser.newContext({ viewport: VIEWPORT });
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("link", { name: "Create an event" })).toBeHidden();
  await expect(guest.getByText("Planning something too?")).toBeHidden();
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(guest.locator("#top .count-word")).toHaveText("photo");

  const invitation = guest.locator("#create-event");
  await invitation.scrollIntoViewIfNeeded();
  await expect(invitation.getByRole("heading", { name: "Planning something too?" })).toBeVisible();
  await expect(invitation).toContainText("It’s free for up to 10 guests.");
  for (const picture of await invitation.locator(".fan img").all()) await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  for (const width of [320, 390]) {
    await guest.setViewportSize({ width, height: 740 });
    await guest.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const how = invitation.getByRole("link", { name: "See how it works" });
    await how.click({ trial: true });
    expect((await how.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const home = guestContext.waitForEvent("page");
  await invitation.getByRole("link", { name: "See how it works" }).click();
  await expect((await home).getByRole("heading", { level: 1 })).toContainText("Everyone’s photos");

  const opened = guestContext.waitForEvent("page");
  await guest.locator("#create-event").getByRole("link", { name: "Create an event" }).click();
  const signIn = await opened;
  await expect(signIn.getByRole("heading", { name: "Create your event" })).toBeVisible();
  await expect(guest.locator("#grid figure")).toHaveCount(1);
});
