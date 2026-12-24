import { expect, test } from "./test";
import { approveButton, countReloads, look, openReview, rowOf } from "./photo-review";
import { HTTP_SERVER, runSql } from "./worker";

test.use({ expectedBrowserErrors: /Failed to load resource/ });

const heading = (count: number) => ({ name: `To review (${count})` });

test("a double tap approves one photo, and so does an Enter key held down", async ({ page }) => {
  const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 6 });
  await approveButton(page, "Guest 02").dblclick({ delay: 20 });
  await expect(rowOf(page, "Guest 02")).toHaveCount(0);
  const spot = (await approveButton(page, "Guest 03").boundingBox())!;
  await page.mouse.click(spot.x + 10, spot.y + 10);
  await look(page);
  await expect(page.getByRole("heading", heading(5))).toBeVisible();
  expect(isApproved("Guest 03")).toBe(false);

  await approveButton(page, "Guest 03").focus();
  await page.keyboard.down("Enter");
  await expect(approveButton(page, "Guest 04")).toBeFocused();
  await look(page);
  await page.keyboard.down("Enter");
  await look(page);
  await page.keyboard.up("Enter");
  await expect(page.getByRole("heading", heading(4))).toBeVisible();
  expect(isApproved("Guest 04")).toBe(false);
});

test("a photo that couldn't be approved stays, says so, and can be approved again", async ({ page }) => {
  const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 3 });
  await page.route("**/approve", (route) => route.abort());
  await approveButton(page, "Guest 02").click();
  await expect(page.locator("#toast-message")).toHaveText("Couldn’t save. Check your signal and try again.");
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await expect(page.getByRole("heading", heading(3))).toBeVisible();
  await page.unroute("**/approve");
  await approveButton(page, "Guest 02").click();
  await expect(rowOf(page, "Guest 02")).toHaveCount(0);
  expect(isApproved("Guest 02")).toBe(true);
});

test("a photo the host already approved elsewhere leaves the list, and one the app couldn't save stays", async ({ page }) => {
  const { waiting, isApproved } = await openReview(page, HTTP_SERVER, { waiting: 3 });
  runSql(`UPDATE photos SET approved = 1 WHERE id = '${waiting[0]!.id}'`);
  await approveButton(page, "Guest 01").click();
  await expect(page.locator("#toast-message")).toHaveText("Already reviewed or deleted.");
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await expect(page.getByRole("heading", heading(2))).toBeVisible();

  await look(page);
  await page.route("**/approve", (route) => route.fulfill({ status: 500, body: "" }));
  await approveButton(page, "Guest 02").click();
  await expect(page.locator("#toast-message")).toHaveText("Couldn’t save. Try again.");
  await expect(approveButton(page, "Guest 02")).toBeEnabled();
  expect(isApproved("Guest 02")).toBe(false);
});

test("an answer that arrives late doesn't bring back a photo approved since", async ({ page }) => {
  const { waiting, isApproved } = await openReview(page, HTTP_SERVER, { waiting: 5 });
  let letThrough = () => {};
  const isLetThrough = new Promise<void>((resolve) => { letThrough = resolve; });
  let hasAnswer = false;
  await page.route(`**/${waiting[0]!.id}/approve`, async (route) => {
    const response = await route.fetch();
    hasAnswer = true;
    await isLetThrough;
    await route.fulfill({ response });
  });
  await approveButton(page, "Guest 01").click();
  await expect.poll(() => hasAnswer).toBe(true);
  await approveButton(page, "Guest 04").click();
  await expect(page.getByRole("heading", heading(3))).toBeVisible();
  await page.locator("#toast-dismiss").click();
  letThrough();
  await expect(page.locator("#toast-message")).toHaveText("Approved");
  await expect(page.getByRole("heading", heading(3))).toBeVisible();
  await expect(rowOf(page, "Guest 04")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "2 photos", exact: true })).toBeVisible();
  expect([isApproved("Guest 01"), isApproved("Guest 04"), isApproved("Guest 05")]).toEqual([true, true, false]);
});

test("Approve all leaves the flagged photo, and only ever approves photos on the page", async ({ page }) => {
  const { waiting, isApproved } = await openReview(page, HTTP_SERVER, { waiting: 5, flagged: [3] });
  const reloads = countReloads(page);
  await approveButton(page, "Guest 01").click();
  await expect(page.getByRole("heading", heading(4))).toBeVisible();
  const listed = page.locator('#to-review input[name="photos"]');
  await expect(listed).toHaveValue([waiting[1], waiting[3], waiting[4]].map((photo) => photo!.id).join(","));

  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT '00000000-0000-4000-8000-${waiting[0]!.id.slice(-12)}', event_id, 'Late Lou', 'image/png', 9000, 0 FROM photos WHERE id = '${waiting[0]!.id}'`);
  await look(page);
  await page.getByRole("button", { name: "Approve all" }).click();
  await expect(page.getByRole("heading", heading(2))).toBeVisible();
  await expect(rowOf(page, "Late Lou")).toBeVisible();
  await expect(approveButton(page, "Guest 03")).toBeFocused();
  expect([isApproved("Guest 02"), isApproved("Guest 03"), isApproved("Guest 05")]).toEqual([true, false, true]);

  await look(page);
  await page.getByRole("button", { name: "Approve all" }).click();
  await expect(rowOf(page, "Late Lou")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve all" })).toHaveCount(0);
  await expect(page.getByText("Approve all leaves out photos")).toHaveCount(0);
  expect(reloads()).toBe(0);
});

test("a photo flagged while Approve all was on screen stays, with the reason", async ({ page }) => {
  const { waiting, isApproved } = await openReview(page, HTTP_SERVER, { waiting: 3 });
  runSql(`UPDATE photos SET flag = 'nudity' WHERE id = '${waiting[1]!.id}'`);
  await page.getByRole("button", { name: "Approve all" }).click();
  await expect(page.getByRole("heading", heading(1))).toBeVisible();
  await expect(rowOf(page, "Guest 02")).toContainText("May show nudity");
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await expect(page.getByRole("button", { name: "Approve all" })).toHaveCount(0);
  await expect(page.locator("#toast-message")).toHaveText("Approved");
  expect([isApproved("Guest 01"), isApproved("Guest 02"), isApproved("Guest 03")]).toEqual([true, false, true]);
});

test("a second Enter waits when the focus went back up to a photo that didn't move", async ({ page }) => {
  const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 3 });
  await page.clock.pauseAt(Date.now() + 60_000);
  await approveButton(page, "Guest 03").press("Enter");
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(approveButton(page, "Guest 02")).toBeEnabled();
  expect(isApproved("Guest 02")).toBe(false);
  await page.clock.runFor(500);
  await page.keyboard.press("Enter");
  await expect(rowOf(page, "Guest 02")).toHaveCount(0);
});

test("a double tap in the photo's sheet doesn't approve the photo that was behind it", async ({ page }) => {
  const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 4 });
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.getByRole("button", { name: "View photo by Guest 04" }).click();
  await page.locator("#review-sheet").getByRole("button", { name: "Approve" }).click();
  await expect(page.locator("#review-sheet")).toBeHidden();
  const behind = (await approveButton(page, "Guest 02").boundingBox())!;
  await page.mouse.click(behind.x + 10, behind.y + 10);
  await expect(approveButton(page, "Guest 02")).toBeEnabled();
  await page.clock.runFor(500);
  await expect(page.getByRole("heading", heading(3))).toBeVisible();
  expect(isApproved("Guest 02")).toBe(false);
});

test("keeping the last reported photo doesn't claim nothing is left when a new one waits", async ({ page }) => {
  const { reported } = await openReview(page, HTTP_SERVER, { reported: 1 });
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT '00000000-0000-4000-8000-${reported[0]!.id.slice(-12)}', event_id, 'Late Lou', 'image/png', 9000, 0 FROM photos WHERE id = '${reported[0]!.id}'`);
  await page.getByRole("button", { name: "Keep photo by Shown 01" }).click();
  await expect(page.locator("#reported-photos")).toHaveCount(0);
  await expect(page.locator("#toast-message")).toHaveText("Kept");
});

test("deleting moves on, from the list and from the photo", async ({ page }) => {
  const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 4 });
  const reloads = countReloads(page);
  const sheet = page.locator("#review-delete-sheet");
  await page.getByRole("button", { name: "Delete photo by Guest 02" }).click();
  await sheet.getByRole("button", { name: "Delete photo" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#toast-message")).toHaveText("Deleted");
  await expect(approveButton(page, "Guest 03")).toBeFocused();

  await look(page);
  await page.getByRole("button", { name: "View photo by Guest 04" }).click();
  await page.locator("#review-delete").click();
  await sheet.getByRole("button", { name: "Delete photo" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(approveButton(page, "Guest 03")).toBeFocused();
  await expect(page.getByRole("heading", heading(2))).toBeVisible();
  expect([isApproved("Guest 01"), isApproved("Guest 02"), isApproved("Guest 03"), isApproved("Guest 04")]).toEqual([false, null, false, null]);
  expect(reloads()).toBe(0);
});

test("approving from the photo closes it, and the last one says nothing is left", async ({ page }) => {
  await openReview(page, HTTP_SERVER, { waiting: 2 });
  const reloads = countReloads(page);
  const sheet = page.locator("#review-sheet");
  await page.getByRole("button", { name: "View photo by Guest 01" }).click();
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(sheet).toBeHidden();
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await look(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#to-review")).toHaveCount(0);
  await expect(page.locator("#toast-message")).toHaveText("Approved. Nothing left to review.");
  await expect(page.locator("h2:focus")).toHaveCount(1);
  expect(reloads()).toBe(0);
});

test("keeping a reported photo moves on to the next one", async ({ page }) => {
  await openReview(page, HTTP_SERVER, { reported: 3 });
  const reloads = countReloads(page);
  await expect(page.getByRole("img", { name: "3 photos", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Keep photo by Shown 01" }).click();
  await expect(page.getByRole("heading", { name: "Reported by guests (2)" })).toBeVisible();
  await expect(page.locator("#toast-message")).toHaveText("Kept");
  await expect(page.getByRole("button", { name: "Keep photo by Shown 02" })).toBeFocused();
  await look(page);
  await page.getByRole("button", { name: "Delete photo by Shown 03" }).click();
  await page.locator("#review-delete-sheet").getByRole("button", { name: "Delete photo" }).click();
  await expect(page.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await expect(page.getByRole("img", { name: "2 photos", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep photo by Shown 02" })).toBeFocused();
  expect(reloads()).toBe(0);
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("Approve still approves the photo and comes back to the page", async ({ page }) => {
    const { isApproved } = await openReview(page, HTTP_SERVER, { waiting: 2 });
    await approveButton(page, "Guest 01").click();
    await expect(page.getByRole("heading", heading(1))).toBeVisible();
    expect(isApproved("Guest 01")).toBe(true);
  });
});

test("a row at the top says how many photos wait, leads down to them, and leaves with the last one", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openReview(page, HTTP_SERVER, { waiting: 2 });
  const row = page.getByRole("link", { name: "2 waiting for you to review" });
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect(approveButton(page, "Guest 01")).not.toBeInViewport();

  await row.click();
  await expect(page.getByRole("heading", { name: "To review (2)" })).toBeInViewport({ ratio: 1 });
  await approveButton(page, "Guest 01").click();
  await expect(page.getByRole("link", { name: "1 waiting for you to review" })).toHaveCount(1);
  await look(page);
  await approveButton(page, "Guest 02").click();
  await expect(page.locator("#to-review")).toHaveCount(0);
  await expect(page.locator("#review-link")).toHaveCount(0);
});
