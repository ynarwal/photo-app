import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("tiles show the Body Raised square at full size while slow thumbnails load", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tile-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Tiles ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Tiles ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('tp${RUN}-1', ${eventId}, 'Cleo', 'image/jpeg', 1001), ('tp${RUN}-2', ${eventId}, 'Cleo', 'image/jpeg', 1002)`,
  );

  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/thumb*", async (route) => {
    await gate;
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });

  await page.goto(path, { waitUntil: "domcontentloaded" });
  const tiles = page.locator("#grid button.open");
  await expect(tiles).toHaveCount(2);

  const raised = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.background = "var(--raised)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  const before = await tiles.first().boundingBox();
  await expect(tiles.first()).toHaveCSS("background-color", raised);
  expect(before!.width).toBeGreaterThan(50);
  expect(Math.abs(before!.height - before!.width)).toBeLessThan(1);

  release();
  await expect(tiles.first().locator("img.loaded")).toHaveCount(1, { timeout: 15_000 });
  const after = await tiles.first().boundingBox();
  expect(after!.height).toBe(before!.height);
});
