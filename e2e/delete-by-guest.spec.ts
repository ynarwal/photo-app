import { expect, test } from "./test";
import { RUN, runSqlForEvent, signedInHost } from "./regressions/helpers";

test("the host deletes every photo by one guest from the filter sheet", async ({ browser }) => {
  const name = `Junk ${RUN}`;
  const host = await signedInHost(browser, "deleteby");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) => [
    ...[1, 2, 3].map((n) => `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('sam${RUN}-${n}', ${id}, 'Sam', 'image/jpeg', ${1000 + n})`),
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('ann${RUN}', ${id}, 'Ann', 'image/jpeg', 2000)`,
  ]);

  await host.goto(new URL(link).pathname);
  await expect(host.locator("button.open")).toHaveCount(4);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await expect(host.locator("#by-delete")).toBeHidden();
  await host.locator("#filter-sheet").getByLabel("Sam").check();
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await expect(host.locator("#by-delete")).toHaveText("Delete all 3 photos by Sam");
  await host.locator("#by-delete").click();
  await expect(host.locator("#by-delete-title")).toHaveText("Delete all 3 photos by Sam?");
  await host.locator("#by-delete-confirm").click();

  await expect(host.locator("button.open")).toHaveCount(1);
  await host.reload();
  await expect(host.locator("button.open")).toHaveCount(1);
  await expect(host.locator("button.open")).toHaveAttribute("data-name", "Ann");
});
