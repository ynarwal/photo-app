import { randomUUID } from "node:crypto";
import { expect, test } from "../test";
import { RUN, runSqlForEvent, signedInHost } from "./helpers";
import { TODAY } from "../worker";

test("the To review rows keep the guest name on one line at 360px", async ({ browser }) => {
  const host = await signedInHost(browser, "review-names");
  await host.goto("/host/new");
  const name = `Review names ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  runSqlForEvent(name, (id) => [
    `UPDATE events SET approval_required = 1 WHERE id = ${id}`,
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES ('${randomUUID()}', ${id}, 'Chloe Martin', 'image/png', ${Date.now()}, 0)`,
  ]);
  await host.reload();

  const row = host.locator(".pending-photo").first();
  const guest = (await row.locator("span").boundingBox())!;
  expect(guest.height).toBeLessThan(30);
  const approve = (await row.getByRole("button", { name: "Approve" }).boundingBox())!;
  const remove = (await row.getByRole("button", { name: "Delete" }).boundingBox())!;
  expect(approve.height).toBeGreaterThanOrEqual(44);
  expect(remove.x).toBeGreaterThan(approve.x + approve.width);
});
