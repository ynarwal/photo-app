import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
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
});
