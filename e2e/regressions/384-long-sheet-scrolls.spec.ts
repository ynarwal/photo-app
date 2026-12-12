import { expect, test } from "@playwright/test";
import { BASE_URL, RUN, runSqlForEvent, signedInHost } from "./helpers";

const UPLOADERS = 30;

test("a long filter sheet fits a 360x640 phone and scrolls to its last choice", async ({ browser }) => {
  const host = await signedInHost(browser, "long-sheet");
  await host.setViewportSize({ width: 360, height: 640 });
  await host.goto("/host/new");
  const name = `Long sheet ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) =>
    Array.from({ length: UPLOADERS }, (_, i) => {
      const n = String(i + 1).padStart(2, "0");
      return `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('00000000-0000-4000-8000-${RUN}0000${n}', ${id}, 'Guest ${n}', 'image/png', ${Date.now() + i})`;
    }),
  );

  await host.goto(new URL(link, BASE_URL).pathname);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  const sheet = host.locator("#filter-sheet");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  expect(box.height).toBeLessThanOrEqual(640 - 32 + 1);

  const last = host.getByLabel(`Guest ${UPLOADERS}`);
  await last.scrollIntoViewIfNeeded();
  const lastBox = (await last.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(640);
  expect(await sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});
