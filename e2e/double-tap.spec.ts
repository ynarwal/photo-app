import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { signedInPage } from "./host-event";
import { runSql, TODAY } from "./worker";

// A service worker's requests skip the test's own routes.
test.use({ serviceWorkers: "block" });

test("tapping Create event twice on a slow connection makes one event", async ({ browser }) => {
  const email = `twice-${randomBytes(4).toString("hex")}@example.com`;
  const host = await signedInPage(browser, email);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill("Tapped twice");
  await host.getByLabel("Date").fill(TODAY);
  let sent = 0;
  await host.route("**/host", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent++;
    const { status, headers } = await route.fetch({ maxRedirects: 0 }).then((response) => ({ status: response.status(), headers: response.headers() }));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ status, headers }).catch(() => {});
  });
  const create = host.getByRole("button", { name: "Create event" });
  await create.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await create.boundingBox())!;
  // A locator's click would wait for the first tap's page to load.
  const tap = () => host.mouse.click(x + width / 2, y + height / 2);
  await tap();
  await expect.poll(() => sent).toBe(1);
  await tap();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  expect(sent).toBe(1);
  const [found] = JSON.parse(runSql(`SELECT COUNT(*) AS n FROM events WHERE host_email = '${email}'`));
  expect(found.results[0].n).toBe(1);
});

test("tapping Email me a sign-in link twice on Create your event sends one email", async ({ page }) => {
  await page.goto("/login?next=/host/new");
  await page.getByLabel("Email").fill("twice@example.com");
  let sent = 0;
  await page.route("**/login", async (route) => {
    sent++;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({ contentType: "text/html", body: "<h1>Check your email</h1>" }).catch(() => {});
  });
  const send = page.getByRole("button", { name: "Email me a sign-in link" });
  await send.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await send.boundingBox())!;
  // A locator's click would wait for the first tap's page to load.
  const tap = () => page.mouse.click(x + width / 2, y + height / 2);
  await tap();
  await expect.poll(() => sent).toBe(1);
  await tap();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(sent).toBe(1);
});
