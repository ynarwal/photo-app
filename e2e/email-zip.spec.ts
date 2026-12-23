import { hostEvent } from "./host-event";
import { expect, test, type Page } from "./test";
import { BASE_URL } from "./worker";

const SEND = "**/download-link";

async function openPanel(page: Page) {
  await page.locator("#download-all").click();
  const panel = page.locator("#download-sheet");
  await expect(panel).toBeVisible();
  return panel;
}

test("a host asks for the zip link in the download panel and reads there whether it was sent", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Zip link", photos: 2 });
  await host.goto(path);
  const panel = await openPanel(host);
  const email = panel.getByRole("button", { name: "Email me a zip link" });
  const status = panel.getByRole("status");
  expect((await email.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await host.route(SEND, (route) => route.abort());
  await email.click();
  await expect(status).toHaveText("We couldn’t send the email. Check your signal and try again.");
  await expect(status).toBeInViewport({ ratio: 1 });
  await expect(email).toBeEnabled();
  await host.unroute(SEND);

  await host.route(SEND, (route) => route.fulfill({ status: 502, contentType: "text/plain", body: "We couldn’t send the email. Please try again." }));
  await email.click();
  await expect(status).toHaveText("We couldn’t send the email. Please try again.");
  await host.unroute(SEND);

  // The local Worker can't reach the email service, so the answer to a sent email stands in for it.
  await host.route(SEND, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }));
  await email.click();
  await expect(status).toHaveText("Link sent to your email.");
  await expect(panel).toBeVisible();
  await expect(host).toHaveURL(new RegExp(`${path}$`));

  await panel.getByRole("button", { name: "Not now" }).click();
  await expect(panel).toBeHidden();
  await openPanel(host);
  await expect(status).toHaveText("");
});

test("a host who was signed out is told so in the panel", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Signed out", photos: 1 });
  await host.goto(path);
  const panel = await openPanel(host);
  await host.context().clearCookies();
  await panel.getByRole("button", { name: "Email me a zip link" }).click();
  await expect(panel.getByRole("status")).toHaveText("You’re signed out. Sign in again to get the link.");
});

test("a guest and the guest preview have only the download in the panel", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Guests", photos: 1 });
  const guest = await (await browser.newContext()).newPage();
  await guest.context().addCookies([{ name: "guest_name", value: "Cleo", url: BASE_URL }]);
  for (const [page, address] of [[guest, path], [host, `${path}?preview=1`]] as const) {
    await page.goto(address);
    const panel = await openPanel(page);
    await expect(panel.getByRole("link", { name: "Download" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Email me a zip link" })).toHaveCount(0);
  }
});
