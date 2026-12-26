import { expect, test } from "../test";
import { BASE_URL, PNG, RUN, signedInHost } from "./helpers";
import { joinAs } from "../join";
import { TODAY } from "../worker";

test("#118 the comment input fills the row and the Post button stays compact", async ({ browser, page }) => {
  const host = await signedInHost(browser, "reg118");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Reg 118 ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(new URL(link, BASE_URL).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  const panel = page.locator("#comments-panel");
  await expect(panel).toHaveClass(/open/);
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await expect(page.locator("#viewer")).toBeVisible();
  const input = (await page.locator("#comment-input").boundingBox())!;
  const post = (await page.locator("#comment-form button").boundingBox())!;
  const viewer = (await page.locator("#viewer").boundingBox())!;
  expect(input.width).toBeGreaterThan(post.width * 2);
  expect(post.x + post.width).toBeLessThanOrEqual(viewer.x + viewer.width);
  expect(input.height).toBeGreaterThanOrEqual(44);
  expect(post.height).toBeGreaterThanOrEqual(44);
});
