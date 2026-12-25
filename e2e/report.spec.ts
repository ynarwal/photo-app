import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { addClip, createPaidEvent, signedInHost } from "./clips";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a guest reports a photo and the host deletes it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'report-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Report party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await cleo.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(cleo.locator("#grid figure")).toHaveCount(1);
  const photoId = await cleo.locator("#grid button.open").getAttribute("data-id");
  await cleo.locator("#grid button.open").click();
  await expect(cleo.locator("#report")).toBeHidden();

  const dan = await (await browser.newContext()).newPage();
  await dan.goto(path);
  await joinAs(dan, "Dan");
  await expect(dan.locator("#grid figure")).toHaveCount(1);
  await dan.locator("#grid button.open").click();
  const reports: string[] = [];
  dan.on("request", (request) => {
    if (request.url().endsWith("/report")) reports.push(request.url());
  });
  const ask = dan.getByRole("dialog", { name: "Report this photo?" });
  await dan.getByRole("button", { name: "Report to host" }).click();
  await expect(ask).toContainText("The host will be told and can take a look.");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  await expect(dan.locator("#viewer")).toBeVisible();
  await expect(dan.getByRole("button", { name: "Report to host" })).toBeEnabled();
  expect(reports).toEqual([]);

  await dan.getByRole("button", { name: "Report to host" }).click();
  await dan.route("**/report", (route) => route.abort());
  await ask.getByRole("button", { name: "Report", exact: true }).click();
  await expect(ask.getByRole("alert")).toHaveText("Couldn’t report the photo. Try again.");
  await expect(ask).toBeVisible();
  await dan.unroute("**/report");
  await ask.getByRole("button", { name: "Report", exact: true }).click();
  await expect(ask).toBeHidden();
  await expect(dan.locator("#toast")).toHaveText("Reported. The host will take a look.");
  await expect(dan.getByRole("button", { name: "Reported" })).toBeDisabled();
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(200);

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await expect(host.locator("#reported-photos .report-count")).toHaveText("Reported by 1 guest");
  await host.getByRole("button", { name: "Delete photo by Cleo" }).click();
  const confirm = host.locator("#review-delete-sheet");
  await expect(confirm).toBeVisible();
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await confirm.getByRole("button", { name: "Delete photo", exact: true }).click();
  await expect(host.getByRole("heading", { name: /Reported by guests/ })).toHaveCount(0);
  expect((await dan.request.get(`${path}/photos/${photoId}/thumb`)).status()).toBe(404);
});

test("the host sees how many guests reported a photo and can keep it", async ({ browser }) => {
  const host = await signedInHost(browser, `report-count-${RUN}@example.com`);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Report count ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await cleo.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(cleo.locator("#grid figure")).toHaveCount(1);

  for (const name of ["Dan", "Eve"]) {
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(path);
    await joinAs(guest, name);
    await guest.locator("#grid button.open").click();
    await guest.getByRole("button", { name: "Report to host" }).click();
    await guest.getByRole("dialog", { name: "Report this photo?" }).getByRole("button", { name: "Report", exact: true }).click();
    await expect(guest.getByRole("button", { name: "Reported" })).toBeDisabled();
  }

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await expect(host.locator("#reported-photos .report-count")).toHaveText("Reported by 2 guests");
  await host.getByRole("button", { name: "View photo by Cleo" }).click();
  const sheet = host.locator("#review-sheet");
  await expect(sheet.getByRole("heading", { name: "Reported photo" })).toBeVisible();
  const photo = sheet.getByRole("img", { name: "Photo by Cleo" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await photo.getAttribute("src")).toMatch(/\/display$/);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await host.getByRole("button", { name: "Keep photo by Cleo" }).click();
  await expect(host.getByRole("heading", { name: /Reported by guests/ })).toHaveCount(0);
});

test("a guest without a name reports a video once they have given one, and the host sees it", async ({ browser }) => {
  const host = await signedInHost(browser, `report-video-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Report video ${RUN}`);
  const hostPage = host.url();
  const cleo = await (await browser.newContext()).newPage();
  await cleo.goto(path);
  await joinAs(cleo, "Cleo");
  await addClip(cleo, path);

  const dan = await (await browser.newContext()).newPage();
  await dan.goto(path);
  await dan.locator("#grid button.open").click();
  await dan.getByRole("button", { name: "Report to host" }).click();
  const ask = dan.getByRole("dialog", { name: "Report this video?" });
  await ask.getByRole("button", { name: "Report", exact: true }).click();
  await dan.locator("#name-sheet").getByRole("textbox").fill("Dan");
  await dan.locator("#name-form button[type=submit]").click();
  await expect(ask).toBeHidden();
  await expect(dan.getByRole("button", { name: "Reported" })).toBeDisabled();

  await host.goto(hostPage);
  await expect(host.getByRole("heading", { name: "Reported by guests (1)" })).toBeVisible();
  await host.getByRole("button", { name: "View video by Cleo" }).click();
  const sheet = host.locator("#review-sheet");
  await expect(sheet.getByRole("heading", { name: "Reported video" })).toBeVisible();
  const player = host.locator("#review-clip");
  await expect(player).toBeVisible();
  await expect(host.locator("#review-photo")).toBeHidden();
  await player.evaluate((el) => (el as HTMLVideoElement).play());
  await expect.poll(() => player.evaluate((el) => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await sheet.getByRole("button", { name: "Keep" }).click();
  await expect(sheet).toBeHidden();
  await expect(host.getByRole("heading", { name: /Reported by guests/ })).toHaveCount(0);
  await expect(host.locator("#toast")).toHaveText("Kept. Nothing left to review.");
});
