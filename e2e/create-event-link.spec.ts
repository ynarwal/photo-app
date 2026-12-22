import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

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
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();

  const nav = host.getByRole("navigation", { name: "Event pages" });
  for (const name of ["Share", "Look", "Settings", "Stats"]) await expect(nav.getByRole("link", { name, exact: true })).toBeInViewport({ ratio: 1 });
  await expect(host.getByRole("heading", { name: "Share with guests" })).toBeInViewport();

  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const guestContext = await browser.newContext({ viewport: VIEWPORT });
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("link", { name: "Create an event" })).toBeHidden();
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(guest.locator("#top .count-word")).toHaveText("photo");

  const opened = guestContext.waitForEvent("page");
  await guest.locator("#create-event").getByRole("link", { name: "Create an event" }).click();
  const signIn = await opened;
  await expect(signIn.getByRole("heading", { name: "Create your event" })).toBeVisible();
  await expect(guest.locator("#grid figure")).toHaveCount(1);
});
