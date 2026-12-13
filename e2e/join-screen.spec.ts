import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 375, height: 667 } });

test("the name screen is the event's own page with the input above the fold", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, welcome_note) VALUES ('join-${RUN}@example.com', 'Join party ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 'Find us by the roses ${RUN}')`,
  );
  await page.goto(`/e/${token}`);
  await page.evaluate((path) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = path;
    const input = document.createElement("input");
    input.name = "name";
    input.value = " ";
    form.append(input);
    document.body.append(form);
    form.submit();
  }, `/e/${token}/name`);

  await expect(page.getByRole("heading", { name: `Join party ${RUN}` })).toBeVisible();
  await expect(page.getByText(`Find us by the roses ${RUN}`)).toBeVisible();
  await expect(page.locator("#counter")).toBeVisible();
  const input = page.getByLabel("Your name");
  const button = page.getByRole("button", { name: "Join" });
  const inputBox = (await input.boundingBox())!;
  const buttonBox = (await button.boundingBox())!;
  expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(667);
  expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(667);

  await expect(page.getByText("Only people with this event’s link see your photos.")).toBeVisible();
  const link = page.getByRole("link", { name: "Privacy" });
  await expect(link).toHaveAttribute("href", "/privacy");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("the Join button stays visible at 360x640 with the privacy line", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, welcome_note) VALUES ('join2-${RUN}@example.com', 'Small party ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 'Find us by the roses ${RUN}')`,
  );
  await page.goto(`/e/${token}`);
  await page.evaluate((path) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = path;
    const input = document.createElement("input");
    input.name = "name";
    input.value = " ";
    form.append(input);
    document.body.append(form);
    form.submit();
  }, `/e/${token}/name`);
  await expect(page.getByText("Only people with this event’s link see your photos.")).toBeVisible();
  const button = page.getByRole("button", { name: "Join" });
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(640);
});
