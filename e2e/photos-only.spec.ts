import { randomBytes } from "node:crypto";
import { joinAs } from "./join";
import { expect, test } from "./test";
import { runSql } from "./worker";

test("a paid event offers photos only, and turns away a video that is added anyway", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('photos-only@example.com', 'Photos only', date('now'), '${token}', ${Date.now()}, 'guests_25')`);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await expect(page.locator("#pick")).toHaveAttribute("accept", "image/*");
  await expect(page.getByRole("button", { name: "Add photos", exact: true })).toBeVisible();
  await page.locator("#pick").setInputFiles({ name: "dance.mp4", mimeType: "video/mp4", buffer: Buffer.from("a video") });
  const refused = page.locator('#grid .uploading[data-state="failed"]');
  await expect(refused).toHaveCount(1);
  await refused.locator("button.local").click();
  await expect(page.locator("#upload-sheet")).toContainText("dance.mp4 isn’t a photo, so it can’t be shared.");
});
