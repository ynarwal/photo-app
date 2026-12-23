import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PHONE = { width: 360, height: 640 };
const SIDEWAYS = { width: 740, height: 360 };
const COMPUTER = { width: 1280, height: 800 };
const LONG_MS = 2 * 60_000;
const CANT_POST = "Couldn’t post the comment.";
const CANT_LOAD = "Couldn’t load the photos. Try again.";
const CANT_SAVE = "Couldn’t save. Try again.";

async function createParty(name: string): Promise<{ path: string; id: number }> {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('messages-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 'guests_25');
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at)
     SELECT '${randomBytes(4).toString("hex")}-0000-4000-8000-000000000001', id, 'Dan', 'image/jpeg', 1000 FROM events WHERE share_token = '${token}'`,
  );
  const id = JSON.parse(runSql(`SELECT id FROM events WHERE share_token = '${token}'`))[0].results[0].id as number;
  return { path: `/e/${token}`, id };
}

async function guestPage(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "guest_name", value: "Cleo", url: BASE_URL }]);
  const page = await context.newPage();
  await page.clock.install();
  return page;
}

async function hostPage(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'messages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

const failPosts = (page: Page) => page.route("**/comments", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));

async function openComments(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  const input = page.locator("#comment-input");
  if (!(await input.isVisible())) await page.locator("#comments-btn").click();
  await expect(input).toBeVisible();
}

async function post(page: Page, comment: string): Promise<void> {
  await page.locator("#comment-input").fill(comment);
  await page.getByRole("button", { name: "Post" }).click();
}

// The names of the buttons and fields in this part of the page that the message sits on top of.
function coveredBy(page: Page, inside: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const toast = document.querySelector("#toast")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .flatMap((part) => [...part.querySelectorAll<HTMLElement>("button, a[href], input, textarea")])
      .filter((control) => !control.closest("#toast") && control.checkVisibility({ visibilityProperty: true }))
      .filter((control) => {
        const box = control.getBoundingClientRect();
        return box.width > 1 && box.left < toast.right && box.right > toast.left && box.top < toast.bottom && box.bottom > toast.top;
      })
      .map((control) => control.id || control.textContent || control.outerHTML);
  }, inside);
}

test("a failure stays until it is dismissed by tap or by keyboard, and leaves the photo open", async ({ browser }) => {
  const { path } = await createParty("Stays");
  const page = await guestPage(browser, PHONE);
  await failPosts(page);
  await openComments(page, path);
  await post(page, "Lovely");
  const toast = page.locator("#toast");
  const dismiss = page.getByRole("button", { name: "Dismiss message" });
  await expect(toast).toHaveText(CANT_POST);
  await page.clock.runFor(LONG_MS);
  await expect(toast).toBeVisible();
  const box = (await dismiss.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await dismiss.click();
  await expect(toast).toBeHidden();
  await expect(page.locator("#comment-input")).toHaveValue("Lovely");

  const send = page.getByRole("button", { name: "Post" });
  await send.press("Enter");
  await expect(toast).toHaveText(CANT_POST);
  await send.focus();
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(dismiss).toBeFocused({ timeout: 200 });
  }).toPass();
  await page.keyboard.press("Enter");
  await expect(toast).toBeHidden();
  await expect(page.locator("#viewer")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.closest("#viewer") !== null && document.activeElement !== document.body)).toBe(true);
  await page.context().close();
});

test("Tab stays inside the delete sheet before and after its message is dismissed", async ({ browser }) => {
  const { path } = await createParty("Trap");
  const host = await hostPage(browser, COMPUTER);
  await host.route("**/delete", (route) => route.abort());
  await host.goto(path);
  await host.locator("button.open").first().click();
  await host.locator("#delete").click();
  const sheet = host.locator("#delete-sheet");
  await sheet.locator("#delete-confirm").click();
  const dismiss = sheet.getByRole("button", { name: "Dismiss message" });
  await expect(dismiss).toBeVisible();
  const focusIn = () => host.evaluate(() => document.activeElement?.closest("dialog")?.id);
  const pressTabAround = async () => {
    for (let i = 0; i < 6; i++) {
      await host.keyboard.press("Tab");
      expect(await focusIn()).toBe("delete-sheet");
    }
  };
  await pressTabAround();
  await dismiss.click();
  await expect(dismiss).toBeHidden();
  await sheet.locator("#delete-cancel").focus();
  await pressTabAround();
  await host.context().close();
});

test("a failure goes once the same action works", async ({ browser }) => {
  const { path } = await createParty("Works");
  const page = await guestPage(browser, PHONE);
  await failPosts(page);
  await openComments(page, path);
  await post(page, "Lovely");
  await expect(page.locator("#toast")).toHaveText(CANT_POST);
  await page.unroute("**/comments");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments .comment")).toHaveCount(1);
  await expect(page.locator("#toast")).toBeHidden();
  await page.context().close();
});

test("each message is announced once, and a repeat is announced again", async ({ browser }) => {
  const { path } = await createParty("Said");
  const page = await guestPage(browser, PHONE);
  await failPosts(page);
  await openComments(page, path);
  await page.evaluate(() => {
    const words = document.querySelector("#toast-message")!;
    new MutationObserver(() => {
      const isHeard = words.textContent !== "" && words.checkVisibility();
      if (isHeard) document.body.dataset.said = `${document.body.dataset.said ?? ""}|${words.textContent}`;
    }).observe(words, { childList: true });
  });
  await post(page, "Lovely");
  const body = page.locator("body");
  await expect(body).toHaveAttribute("data-said", `|${CANT_POST}`);
  await page.locator("#comments-close").click();
  await page.locator("#close").click();
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("#toast")).toHaveText(CANT_POST);
  await expect(page.locator("#toast")).toBeVisible();
  await expect(body).toHaveAttribute("data-said", `|${CANT_POST}`);

  await page.locator("button.open").first().click();
  await page.locator("#comments-btn").click();
  await post(page, "Lovely");
  await expect(body).toHaveAttribute("data-said", `|${CANT_POST}|${CANT_POST}`);
  await page.context().close();
});

test("Escape closes the photo first, then the message left on the page", async ({ browser }) => {
  const { path } = await createParty("Escape");
  const page = await guestPage(browser, COMPUTER);
  await failPosts(page);
  await openComments(page, path);
  await post(page, "Lovely");
  await expect(page.locator("#toast")).toHaveText(CANT_POST);
  await page.keyboard.press("Escape");
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("#toast")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#toast")).toBeHidden();
  await page.context().close();
});

for (const viewport of [{ width: 320, height: 568 }, PHONE, SIDEWAYS, COMPUTER]) {
  test(`at ${viewport.width} by ${viewport.height} a message covers no button of the bar, the photo or an open sheet`, async ({ browser }) => {
    const { path } = await createParty(`Clear ${viewport.width}`);
    const page = await guestPage(browser, viewport);
    await page.route("**/*fragment=1*", (route) => route.abort());
    await page.goto(path);
    await page.getByRole("button", { name: "Mine" }).click();
    const toast = page.locator("#toast");
    await expect(toast).toHaveText(CANT_LOAD);
    await expect(toast).toBeInViewport({ ratio: 1 });
    expect(await coveredBy(page, "#bar, #top .actions")).toEqual([]);

    await page.locator("#status").evaluate((status: HTMLElement) => {
      status.hidden = false;
      status.innerHTML = "<button type='button'>3 waiting for the hourly limit, will retry in a while. Tap to retry now</button>";
    });
    await expect(toast).toBeInViewport({ ratio: 1 });
    expect(await coveredBy(page, "#bar")).toEqual([]);
    await page.locator("#status").evaluate((status: HTMLElement) => {
      status.hidden = true;
    });

    await page.getByRole("button", { name: "Filter and sort" }).click();
    await expect(toast).toBeInViewport({ ratio: 1 });
    expect(await coveredBy(page, "#filter-sheet")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("#filter-sheet")).toBeHidden();
    await page.waitForFunction(() => !history.state?.sheet);

    await page.locator("button.open").first().click();
    await expect(page.locator("#viewer")).toBeVisible();
    await expect(toast).toBeInViewport({ ratio: 1 });
    expect(await coveredBy(page, "#viewer")).toEqual([]);
    if (viewport !== COMPUTER) {
      await page.locator("#comments-btn").click();
      await expect(page.locator("#comments-panel")).toHaveClass(/open/);
      expect(await coveredBy(page, "#comments-panel")).toEqual([]);
    }
    await page.context().close();
  });
}

for (const viewport of [PHONE, SIDEWAYS, COMPUTER]) {
  test(`at ${viewport.width} by ${viewport.height} a failed save covers nothing in any of the host's sheets`, async ({ browser }) => {
    const { id } = await createParty(`Sheets ${viewport.width}`);
    const host = await hostPage(browser, viewport);
    await host.goto(`/host/events/${id}`);
    await goToHostPage(host, "Settings");
    await host.route(/\/host\/events\/\d+\/approval(\?|$)/, (route) => route.abort());
    await host.getByRole("button", { name: /^Approve photos first/ }).click();
    const approval = host.locator("#approval-sheet");
    await approval.getByRole("switch").click();
    const toast = host.locator("#toast");
    await expect(toast).toHaveText(CANT_SAVE);
    expect(await coveredBy(host, "#approval-sheet")).toEqual([]);
    await toast.getByText(CANT_SAVE).click();
    await expect(approval).toBeVisible();

    await host.keyboard.press("Escape");
    await expect(approval).toBeHidden();
    await expect(toast).toBeVisible();
    const sheetIds = await host.locator("dialog.sheet").evaluateAll((sheets) => sheets.map((sheet) => sheet.id));
    expect(sheetIds.length).toBeGreaterThan(10);
    for (const sheetId of sheetIds) {
      const sheet = host.locator(`#${sheetId}`);
      await sheet.evaluate((dialog: HTMLDialogElement) => dialog.showModal());
      await expect(sheet.locator("#toast")).toBeInViewport({ ratio: 1 });
      await sheet.evaluate((dialog) => Promise.all(dialog.getAnimations().map((animation) => animation.finished)));
      expect(await coveredBy(host, `#${sheetId}`), sheetId).toEqual([]);
      await sheet.evaluate((dialog: HTMLDialogElement) => dialog.close());
    }
    await host.context().close();
  });
}
