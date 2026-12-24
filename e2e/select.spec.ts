import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("holding a photo for half a second starts selecting it; a tap still opens it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'hold-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Hold party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Hana");
  const files = [1, 2].map((n) => ({ name: `h${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(2);

  const touch = (type: string, index: number) =>
    page.locator("button.open").nth(index).evaluate((el, type) => {
      const t = new Touch({ identifier: 1, target: el, clientX: 10, clientY: 10 });
      const list = type === "touchend" ? [] : [t];
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [t] }));
    }, type);

  await touch("touchstart", 0);
  await expect(page.locator("#selected-count")).toHaveText("1 selected");
  await touch("touchend", 0);
  await page.locator("button.open").nth(0).dispatchEvent("click");
  await expect(page.locator("#selected-count")).toHaveText("1 selected");
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#viewer")).not.toBeVisible();

  await page.locator("#select-cancel").click();
  await touch("touchstart", 1);
  await touch("touchend", 1);
  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("#viewer")).toBeVisible();
});

test("guests select two photos and download them as a zip",async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'select-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Select party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = [1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(3);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#add")).not.toBeVisible();
  await expect(page.locator("#select-toggle")).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancel selection" })).toBeVisible();
  await expect(page.locator("#selected-download")).toBeDisabled();
  await page.setViewportSize({ width: 360, height: 780 });
  for (const item of await page.locator("#selectbar > :visible").all()) {
    const box = await item.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(48);
  }
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("button.open .check").nth(0)).toBeVisible();
  await page.locator("button.open").nth(0).click();
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("button.open").nth(1)).toHaveAttribute("aria-pressed", "false");
  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#selected-count")).toHaveText("2 selected");
  await expect(page.getByRole("button", { name: "Download 2" })).toBeEnabled();
  await expect(page.locator("#selected-download")).toHaveText("Download 2");
  await expect(page.locator("#viewer")).not.toBeVisible();

  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("3 selected");
  await expect(page.locator("#selected-download")).toHaveText("Download 3");
  await expect(page.locator("#select-all")).toHaveText("Deselect all");
  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#selected-download")).toBeDisabled();
  await expect(page.locator("#selected-download")).toHaveText("Download");
  await page.locator("button.open").nth(0).click();
  await page.locator("#select-cancel").click();
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);
  expect(pageErrors).toEqual([]);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").nth(0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").nth(0).click();
  await page.locator("button.open").nth(1).click();

  const download = page.waitForEvent("download");
  await page.locator("#selected-download").click();
  const zip = await download;
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  const buf = readFileSync(await zip.path());
  expect(buf.readUInt16LE(buf.length - 22 + 10)).toBe(2);
});

test("the host selects three photos and deletes them after one confirmation", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'bulkdel-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Bulk delete ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  const files = [1, 2, 3, 4].map((n) => ({ name: `d${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(4);
  await expect(page.locator(".uploading")).toHaveCount(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator("#selected-delete")).toBeHidden();
  for (const n of [0, 1, 2]) await page.locator("button.open").nth(n).click();
  await expect(page.locator("#selected-delete")).toBeVisible();
  await page.locator("#selected-delete").click();
  await expect(page.locator("#bulk-delete-title")).toHaveText("Delete 3 photos? This can’t be undone.");
  await page.locator("#bulk-delete-confirm").click();

  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "3 photos deleted" })).toHaveCount(1);
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("#select-toggle")).toBeFocused();
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);
});

test("the message that some photos couldn't be deleted goes once a later delete works", async ({ browser }) => {
  const shareToken = randomBytes(16).toString("hex");
  const ids = [1, 2, 3].map(() => randomUUID());
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('partdel-${RUN}@example.com', 'Part delete ${RUN}', '2027-01-15', '${shareToken}', ${Date.now()})`);
  for (const id of ids) runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${id}', id, 'Dan', 'image/jpeg', 1000 FROM events WHERE share_token = '${shareToken}'`);
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'partdel-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto(`/e/${shareToken}`);
  const deletes = "**/photos/delete";
  await page.route(deletes, (route) => route.fulfill({ json: { deleted: [route.request().postDataJSON().ids[0]] } }));
  const deleteFirst = async (count: number) => {
    await page.getByRole("button", { name: "Select", exact: true }).click();
    for (let n = 0; n < count; n++) await page.locator("button.open").nth(n).click();
    await page.locator("#selected-delete").click();
    await page.locator("#bulk-delete-confirm").click();
    await expect(page.locator("#selectbar")).toBeHidden();
  };
  await deleteFirst(2);
  const toast = page.locator("#toast");
  await expect(toast).toHaveText("Some photos couldn’t be deleted.");
  await expect(page.locator("button.open")).toHaveCount(2);

  await page.unroute(deletes);
  await deleteFirst(1);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(toast).toBeHidden();
  await context.close();
});

test("selecting by keyboard starts on a photo, says how many are chosen and ends on Select", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: `Select keys ${RUN}`, photos: 3 });
  await page.goto(path);
  const select = page.locator("#select-toggle");
  const tiles = page.locator("#grid button.open");

  await select.focus();
  await page.keyboard.press("Enter");
  await expect(tiles.first()).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.getByRole("status").filter({ hasText: "2 selected" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel selection" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(select).toBeFocused();
});

for (const width of [320, 390]) {
  test(`at ${width}px a host's selection bar takes two rows, and stays the same height as photos are picked`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const share = randomBytes(16).toString("hex");
    const email = `rows-${width}-${RUN}@example.com`;
    runSql(
      `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000});
       INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${email}', 'Rows ${RUN}', '2027-01-15', '${share}', ${Date.now()});
       INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${randomUUID()}', id, 'Dan', 'image/jpeg', 1000 FROM events WHERE share_token = '${share}'`,
    );
    const context = await browser.newContext({ viewport: { width, height: 700 } });
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto(`/e/${share}`);
    const top = async (selector: string) => (await host.locator(selector).boundingBox())!.y;
    const barHeight = async () => (await host.locator("#selectbar").boundingBox())!.height;

    await host.locator("#select-toggle").click();
    const emptyHeight = await barHeight();
    await host.locator("button.open").first().click();
    await expect(host.locator("#selected-delete")).toBeVisible();

    expect(await barHeight()).toBe(emptyHeight);
    expect(await top("#select-all")).toBe(await top("#select-cancel"));
    expect(await top("#selected-delete")).toBe(await top("#selected-download"));
    expect(await top("#selected-download")).toBeGreaterThan(await top("#select-all"));
  });
}
