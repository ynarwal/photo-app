import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const SLIDESHOW_CHECK_MS = 20_000;

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function createEvent(host: Page, name: string): Promise<{ path: string; id: number }> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const id = Number(new URL(host.url()).pathname.split("/").pop());
  // The reveal and the slideshow come with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${id}`);
  await host.reload();
  await expect(host.locator("section.event")).toBeVisible();
  return { path: new URL(link).pathname, id };
}

async function guestWithPhoto(browser: Browser, path: string, name: string): Promise<{ page: Page; photo: string }> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await joinAs(page, name);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  return { page, photo: (await page.locator("#grid button.open").getAttribute("data-id"))! };
}

test("a hidden photo's URLs are refused to other guests until the reveal time", async ({ browser }) => {
  const host = await signedInHost(browser, `reveal-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Reveal party ${RUN}`);
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^When guests see photos/ }).click();
  await host.getByRole("radio", { name: "At a time I pick" }).check();
  await host.getByLabel("Date and time").fill("2030-01-01T21:00");
  await host.getByRole("button", { name: "Save time" }).click();
  await expect(host.getByText("Guests see everyone’s photos")).toBeVisible();
  await expect(host.getByRole("radio", { name: "At a time I pick" })).toBeChecked();

  const cleo = await guestWithPhoto(browser, path, "Cleo");
  const dan = await guestWithPhoto(browser, path, "Dan");
  await expect(dan.page.getByText("Everyone’s photos appear")).toBeVisible();
  await expect(dan.page.locator("#grid button.open")).toHaveCount(1);
  await expect(dan.page.locator(`#grid button.open[data-id="${cleo.photo}"]`)).toHaveCount(0);

  const base = `${path}/photos/${cleo.photo}`;
  for (const url of [`${base}/thumb`, `${base}/display`, `${base}/original`, `${base}/original?download`]) {
    expect((await dan.page.request.get(url)).status(), url).toBe(404);
    expect((await cleo.page.request.get(url)).status(), url).toBe(200);
    expect((await host.request.get(url)).status(), url).toBe(200);
  }
  const danZip = Buffer.from(await (await dan.page.request.get(`${path}/photos.zip`)).body());
  expect(danZip.includes("dan-")).toBe(true);
  expect(danZip.includes("cleo-")).toBe(false);
  const danList = (await (await dan.page.request.get(`${path}/slideshow/photos`)).json()) as { ids: string[] };
  expect(danList.ids).toEqual([dan.photo]);

  await host.goto(`${path}/slideshow`);
  await expect(host.getByText("Everyone’s photos appear")).toBeVisible();
  await expect(host.locator("img")).toHaveCount(0);

  runSql(`UPDATE events SET reveal_at = ${Date.now() - 1000} WHERE id = ${id}`);
  await dan.page.reload();
  await expect(dan.page.locator("#grid button.open")).toHaveCount(2);
  await expect(dan.page.getByText("Everyone’s photos appear")).toHaveCount(0);
  expect((await dan.page.request.get(`${base}/thumb`)).status()).toBe(200);
});

test("photos fill in without a reload when the reveal time passes with the page open", async ({ browser }) => {
  const host = await signedInHost(browser, `fill-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Fill in ${RUN}`);
  runSql(`UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.now() + 3600_000} WHERE id = ${id}`);

  const cleo = await guestWithPhoto(browser, path, "Cleo");
  const dan = await guestWithPhoto(browser, path, "Dan");
  await expect(dan.page.locator("#grid button.open")).toHaveCount(1);

  await dan.page.evaluate(() => ((window as unknown as { marker: string }).marker = "same page"));
  const revealAt = Date.now() + 3000;
  runSql(`UPDATE events SET reveal_at = ${revealAt} WHERE id = ${id}`);
  await dan.page.reload();
  await dan.page.evaluate(() => ((window as unknown as { marker: string }).marker = "same page"));

  await expect(dan.page.locator(`#grid button.open[data-id="${cleo.photo}"]`)).toHaveCount(1, { timeout: 15_000 });
  await expect(dan.page.locator("#counter")).toHaveAttribute("aria-label", "2 photos");
  expect(await dan.page.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("same page");
});

test("guests see how long is left when the reveal is soon, and the line is gone after it", async ({ browser }) => {
  const host = await signedInHost(browser, `countdown-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Countdown ${RUN}`);
  runSql(`UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.now() + 2 * 3600_000 - 60_000} WHERE id = ${id}`);

  const guest = await guestWithPhoto(browser, path, "Cleo");
  await expect(guest.page.locator("#reveal .lead")).toHaveText("Everyone’s photos appear in 2 hours.");

  runSql(`UPDATE events SET reveal_at = ${Date.now() - 1000} WHERE id = ${id}`);
  await guest.page.reload();
  await expect(guest.page.getByText("Everyone’s photos appear")).toHaveCount(0);
});

test("a far-off reveal shows the time in the guest's time zone", async ({ browser }) => {
  const host = await signedInHost(browser, `zone-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Zone ${RUN}`);
  runSql(`UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.UTC(2030, 0, 1, 22, 0)} WHERE id = ${id}`);

  const context = await browser.newContext({ timezoneId: "America/New_York", locale: "en-US" });
  const page = await context.newPage();
  await page.goto(path);
  await joinAs(page, "Cleo");
  await expect(page.locator("#reveal .lead")).toContainText("Everyone’s photos appear Tue 1 Jan at");
  await expect(page.locator("#reveal .lead")).toContainText(/5:00\s?pm/);
});

test("with Only me, guests only ever see their own photos", async ({ browser }) => {
  const host = await signedInHost(browser, `only-me-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Only me ${RUN}`);
  await goToHostPage(host, "Settings");
  const saved = host.waitForResponse((res) => res.url().endsWith(`/host/events/${id}/settings`) && res.request().method() === "GET");
  await host.getByRole("button", { name: /^When guests see photos/ }).click();
  await host.getByRole("radio", { name: "Only me" }).check();
  await saved;
  await expect(host.getByRole("radio", { name: "Only me" })).toBeChecked();
  await host.reload();
  await goToHostPage(host, "Settings");
  await expect(host.getByRole("button", { name: /^When guests see photos/ })).toContainText("Only me");

  const cleo = await guestWithPhoto(browser, path, "Cleo");
  const dan = await guestWithPhoto(browser, path, "Dan");
  await expect(dan.page.getByText("The hosts are collecting everyone’s photos.")).toBeVisible();
  expect((await dan.page.request.get(`${path}/photos/${cleo.photo}/thumb`)).status()).toBe(404);

  await host.goto(path);
  await expect(host.locator("#grid button.open")).toHaveCount(2);
});

test("an open slideshow goes back to the waiting card when the host moves the reveal later", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `reshow-${RUN}@example.com`);
  const { path, id } = await createEvent(host, `Hide again ${RUN}`);
  await guestWithPhoto(browser, path, "Cleo");

  await host.clock.install();
  await host.goto(`${path}/slideshow`);
  await expect(host.locator("#stage img.on")).toHaveCount(1);

  runSql(`UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.now() + 3600_000} WHERE id = ${id}`);
  await host.clock.fastForward(SLIDESHOW_CHECK_MS);
  await expect(host.getByText("Everyone’s photos appear")).toBeVisible({ timeout: 45_000 });
  await expect(host.locator("img")).toHaveCount(0);

  runSql(`UPDATE events SET reveal_mode = 'now', reveal_at = NULL WHERE id = ${id}`);
  await host.clock.fastForward(SLIDESHOW_CHECK_MS);
  await expect(host.locator("#stage img.on")).toHaveCount(1, { timeout: 45_000 });
});

test("a choice that couldn't be saved goes back to the one guests really have", async ({ browser }) => {
  const host = await signedInHost(browser, `reveal-offline-${RUN}@example.com`);
  const { id } = await createEvent(host, `Reveal offline ${RUN}`);
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^When guests see photos/ }).click();
  const saves = new RegExp(`/host/events/${id}/reveal(\\?|$)`);
  await host.route(saves, (route) => route.abort());
  await host.getByRole("radio", { name: "Only me" }).click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t save. Check your signal and try again.");
  await expect(host.getByRole("radio", { name: "Right away" })).toBeChecked();

  await host.unroute(saves);
  await host.getByRole("radio", { name: "Only me" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(host.locator("dialog[open] #toast")).toBeInViewport({ ratio: 1 });
  await expect(host.getByRole("radio", { name: "Only me" })).toBeChecked();
});

test("the cover picker says when photos didn't load, and loads them the next time it opens", async ({ browser }) => {
  const host = await signedInHost(browser, `cover-offline-${RUN}@example.com`);
  const { path } = await createEvent(host, `Cover offline ${RUN}`);
  await guestWithPhoto(browser, path, "Cleo");
  await goToHostPage(host, "Look");
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  await host.route("**/cover-photos?*", (route) => route.abort());
  await host.locator("#cover-change").click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t load the photos. Close this and try again.");
  await host.keyboard.press("Escape");

  await host.unroute("**/cover-photos?*");
  await host.locator("#cover-change").click();
  await expect(host.locator("#cover-grid .tile")).toHaveCount(1);
  await expect(host.locator("#toast")).toBeHidden();
});
