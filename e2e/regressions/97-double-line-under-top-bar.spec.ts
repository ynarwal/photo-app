import { expect, test } from "@playwright/test";
import { RUN, signedInHost } from "./helpers";

test("#97 no second line under the top bar on the host event page", async ({ browser }) => {
  const host = await signedInHost(browser, "reg97");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Reg 97 ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".appbar + section.event").first()).toHaveCSS("border-top-width", "0px");
});
