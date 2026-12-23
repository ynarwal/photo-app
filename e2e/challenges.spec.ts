import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("host adds a suggested challenge and a guest's photo from it lands in its album", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'challenges-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Challenges ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await goToHostPage(host, "Look");
  await host.getByRole("button", { name: /^Photo challenges/ }).click();
  await host.getByRole("button", { name: "Add The cake" }).click();
  await expect(host.locator("#challenge-list li .name")).toHaveText(["The cake"]);
  await expect(host.getByRole("button", { name: "Add The cake" })).toHaveCount(0);
  await expect(host.getByRole("button", { name: /^Photo challenges/ })).toContainText("1");

  await page.goto(path);
  const challenge = page.locator("#challenges .challenge", { hasText: "The cake" });
  await expect(challenge).toBeVisible();
  await expect(page.locator("#challenges-tally")).toHaveText("0 of 1 done");
  await expect(challenge.locator(".count")).toHaveText("Be the first");

  const chooser = page.waitForEvent("filechooser");
  await challenge.click();
  const sheet = page.locator("#name-sheet");
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Choose photos" }).click();
  await (await chooser).setFiles([{ name: "cake.png", mimeType: "image/png", buffer: PNG }]);

  await expect(challenge).toHaveClass(/done/);
  await expect(challenge.locator(".count")).toHaveText("1 photo");
  await expect(page.locator("#challenges-tally")).toHaveText("1 of 1 done");
  await expect(page.getByRole("button", { name: "The cake", pressed: true })).toBeVisible();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);

  await page.reload();
  await expect(page.locator("#challenges .challenge.done")).toContainText("The cake");
  await expect(page.locator("#challenges .challenge.done .count")).toHaveText("1 photo");
  await page.locator("#tabs").getByRole("button", { name: "The cake" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
});

test("a photo picked for a challenge goes to it even when the challenge's photos don't load", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('weak-${RUN}@example.com', 'Weak ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);
  runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) SELECT id, 'The cake', ${Date.now()}, 1 FROM events WHERE share_token = '${token}'`);
  let dropSignal = () => {};
  const signalDropped = new Promise<void>((resolve) => (dropSignal = resolve));
  await page.route("**/*fragment=1*", async (route) => {
    await signalDropped;
    await route.abort();
  });
  await page.goto(`/e/${token}`);

  const challenge = page.locator("#challenges .challenge", { hasText: "The cake" });
  const chooser = page.waitForEvent("filechooser");
  await challenge.click();
  const sheet = page.locator("#name-sheet");
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Choose photos" }).click();
  const opened = await chooser;
  dropSignal();
  await expect(page.getByText("Couldn’t open the album. Try again.")).toBeVisible();
  await opened.setFiles([{ name: "cake.png", mimeType: "image/png", buffer: PNG }]);
  await expect(challenge).toHaveClass(/done/);

  await page.unroute("**/*fragment=1*");
  await page.reload();
  await expect(challenge).toHaveClass(/done/);
  await expect(challenge.locator(".count")).toHaveText("1 photo");
});

test("viewers of a Just me event see no challenges", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'challenges-justme-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Solo ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await goToHostPage(host, "Look");
  await host.getByRole("button", { name: /^Photo challenges/ }).click();
  await host.getByRole("button", { name: "Add Someone laughing" }).click();
  await expect(host.locator("#challenge-list li .name")).toHaveText(["Someone laughing"]);
  await host.keyboard.press("Escape");
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Just me/ }).click();
  await host.getByRole("switch", { name: "Just me" }).check();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await host.keyboard.press("Escape");
  await expect(host.locator("#challenge-list")).toHaveCount(0);

  await page.goto(new URL(link).pathname);
  await expect(page.locator("#grid")).toBeAttached();
  await expect(page.locator("#challenges")).toHaveCount(0);
});

test("a photo already added counts for the challenge it is picked for, and still does after a reload", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('again-${RUN}@example.com', 'Again ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);
  runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) SELECT id, 'The cake', ${Date.now()}, 1 FROM events WHERE share_token = '${token}'`);
  const photo = [{ name: "cake.png", mimeType: "image/png", buffer: distinct(PNG) }];

  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(photo);
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator(".uploading")).toHaveCount(0);

  const challenge = page.locator("#challenges .challenge", { hasText: "The cake" });
  await expect(challenge).not.toHaveClass(/done/);
  const chooser = page.waitForEvent("filechooser");
  await challenge.click();
  await (await chooser).setFiles(photo);
  await expect(challenge).toHaveClass(/done/);

  await page.reload();
  await expect(challenge).toHaveClass(/done/);
  await expect(challenge.locator(".count")).toHaveText("1 photo");
  await page.locator("#tabs").getByRole("button", { name: "The cake" }).click();
  await expect(page.locator("#grid figure:visible")).toHaveCount(1);
});

test("a photo already in one challenge isn't ticked for another it stays out of", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('two-${RUN}@example.com', 'Two ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);
  for (const [i, name] of ["The cake", "The first dance"].entries()) {
    runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) SELECT id, '${name}', ${Date.now()}, ${i + 1} FROM events WHERE share_token = '${token}'`);
  }
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  const photo = [{ name: "cake.png", mimeType: "image/png", buffer: distinct(PNG) }];
  const add = async (name: string) => {
    const chooser = page.waitForEvent("filechooser");
    await page.locator("#challenges .challenge", { hasText: name }).click();
    const answered = page.waitForResponse((r) => r.url().endsWith("/photos/known"));
    await (await chooser).setFiles(photo);
    await answered;
    await expect(page.locator(".uploading")).toHaveCount(0);
  };
  await add("The cake");
  await expect(page.locator("#challenges-tally")).toHaveText("1 of 2 done");
  await add("The first dance");
  await expect(page.locator("#challenges-tally")).toHaveText("1 of 2 done");
  await expect(page.locator("#challenges .challenge.done")).toHaveText(/The cake/);
});
