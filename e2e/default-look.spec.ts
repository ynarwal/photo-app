import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { openMore, startEditing } from "./edit-event";
import { hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";

const COBALT = "rgb(31, 79, 216)";
const COLOUR_OR_LOGO = /colour|logo/i;

test("an event that was given a colour and a logo shows the default line and no logo, and offers neither", async ({ browser }) => {
  const logo = randomBytes(16).toString("hex");
  const { host, id, path } = await hostEvent(browser, { name: "Garden party", photos: 1, settings: `wrapper = 'rose', logo = '${logo}'` });

  await host.goto(path);
  const band = host.locator("#top");
  await expect(band.getByRole("heading", { level: 1 })).toHaveText("Garden party");
  await expect(band).toHaveCSS("border-top-width", "4px");
  await expect(band).toHaveCSS("border-top-color", COBALT);
  await expect(band.locator("img")).toHaveCount(0);
  expect(await host.content()).not.toContain(logo);

  await startEditing(host);
  await expect(host.getByRole("button", { name: "Add a cover" })).toBeVisible();
  await expect(host.getByRole("button", { name: COLOUR_OR_LOGO })).toHaveCount(0);
  const more = await openMore(host);
  await expect(more.getByRole("switch", { name: "Likes" })).toBeVisible();
  await expect(more.getByRole("button", { name: COLOUR_OR_LOGO })).toHaveCount(0);

  await host.goto(`/host/events/${id}`);
  for (const name of ["Look", "Settings"] as const) {
    await goToHostPage(host, name);
    await expect(host.getByRole("button", { name: COLOUR_OR_LOGO })).toHaveCount(0);
  }
});
