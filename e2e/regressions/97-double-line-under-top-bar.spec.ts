import { expect, test } from "../test";
import { RUN, signedInHost } from "./helpers";
import { TODAY } from "../worker";

test("#97 no second line under the top bar on the host event page", async ({ browser }) => {
  const host = await signedInHost(browser, "reg97");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Reg 97 ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".appbar + main > section.event").first()).toHaveCSS("border-top-width", "0px");
});
