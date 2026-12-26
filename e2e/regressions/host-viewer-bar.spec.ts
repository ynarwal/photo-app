import { randomUUID } from "node:crypto";
import { expect, test } from "../test";
import { BASE_URL, RUN, runSqlForEvent, signedInHost } from "./helpers";
import { TODAY } from "../worker";

test("the host's viewer bar fits at 360px with a long uploader name", async ({ browser }) => {
  const host = await signedInHost(browser, "viewer-bar");
  await host.goto("/host/new");
  const name = `Viewer bar ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) => [
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('${randomUUID()}', ${id}, 'Maximiliana Wolfeschlegelsteinhausen-Bergerdorff', 'image/png', ${Date.now()})`,
  ]);

  await host.goto(new URL(link, BASE_URL).pathname);
  await host.locator("button.open").first().click();
  await expect(host.locator("#viewer")).toBeVisible();
  const who = (await host.locator("#who").boundingBox())!;
  expect(who.height).toBeLessThan(30);
  for (const id of ["comments-btn", "like-full", "star-full", "download", "more-btn"]) {
    const box = (await host.locator(`#${id}`).boundingBox())!;
    expect(box.width, id).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width, id).toBeLessThanOrEqual(360);
  }
});
