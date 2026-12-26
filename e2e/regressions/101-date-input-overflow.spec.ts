import { expect, test } from "../test";
import { expectInsideContainer } from "../layout";
import { signedInHost } from "./helpers";
import { TODAY } from "../worker";

test("#101 the date input stays inside its card and left-aligned", async ({ browser }) => {
  const host = await signedInHost(browser, "reg101");
  await host.goto("/host/new");
  const date = host.getByLabel("Date");
  await date.fill(TODAY);
  await expectInsideContainer(host);
  await expect(date).toHaveCSS("text-align", "left");
  await expect(date).toHaveCSS("min-width", "0px");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
