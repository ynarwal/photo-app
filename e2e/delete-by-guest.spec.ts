import { expect, test } from "./test";
import { RUN, runSqlForEvent, signedInHost } from "./regressions/helpers";
import { TODAY } from "./worker";

test("the host deletes every photo by one guest from the filter sheet", async ({ browser }) => {
  const name = `Junk ${RUN}`;
  const host = await signedInHost(browser, "deleteby");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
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
  await expect(host.getByRole("status").filter({ hasText: "3 photos by Sam deleted" })).toHaveCount(1);
  await host.reload();
  await expect(host.locator("button.open")).toHaveCount(1);
  await expect(host.locator("button.open")).toHaveAttribute("data-name", "Ann");
});

test("the delete-all button is disabled and busy while the request runs", async ({ browser }) => {
  const name = `Slow ${RUN}`;
  const host = await signedInHost(browser, "deletebybusy");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) => [
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('busy-sam${RUN}', ${id}, 'Sam', 'image/jpeg', 1000)`,
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('busy-ann${RUN}', ${id}, 'Ann', 'image/jpeg', 2000)`,
  ]);

  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await host.route("**/photos/delete-by", async (route) => {
    await gate;
    await route.continue();
  });
  await host.goto(new URL(link).pathname);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.locator("#filter-sheet").getByLabel("Sam").check();
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.locator("#by-delete").click();
  const confirm = host.locator("#by-delete-confirm");
  await confirm.click();
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveAttribute("aria-busy", "true");
  release();
  await expect(host.locator("button.open")).toHaveCount(1);
});

test("the ones that went leave the grid when some of a guest's photos can't be deleted", async ({ browser }) => {
  const name = `Partly ${RUN}`;
  const host = await signedInHost(browser, "deletebypartly");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const samPhoto = (n: number) => `part-sam${RUN}-${n}`;
  runSqlForEvent(name, (id) => [
    ...[1, 2, 3].map((n) => `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('${samPhoto(n)}', ${id}, 'Sam', 'image/jpeg', ${1000 + n})`),
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('part-ann${RUN}', ${id}, 'Ann', 'image/jpeg', 2000)`,
  ]);
  await host.route("**/photos/delete-by", (route) => {
    runSqlForEvent(name, () => [1, 2].map((n) => `DELETE FROM photos WHERE id = '${samPhoto(n)}'`));
    return route.fulfill({ json: { deleted: 2, left: 1 } });
  });

  await host.goto(new URL(link).pathname);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.locator("#filter-sheet").getByLabel("Sam").check();
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await expect(host.locator("button.open")).toHaveCount(3);
  await host.locator("#by-delete").click();
  await host.locator("#by-delete-confirm").click();

  await expect(host.locator("#by-delete-error")).toHaveText("Some photos couldn’t be deleted. Try again.");
  await expect(host.locator("button.open")).toHaveCount(1);
  await expect(host.locator("button.open")).toHaveAttribute("data-id", samPhoto(3));
  await expect(host.locator("#by-delete-title")).toHaveText("Delete all 1 photo by Sam?");
  await expect(host.locator("#by-delete-sheet")).toBeVisible();
});
