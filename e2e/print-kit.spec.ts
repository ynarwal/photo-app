import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

async function hostWithEvent(browser: Browser, label: string, share: "stub" | "none" | "browser") {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'kit-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  if (share === "none") {
    await host.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "share", { value: undefined });
    });
  }
  if (share === "stub") {
    await host.addInitScript(() => {
      const shared: unknown[] = [];
      Object.assign(window, { shared });
      navigator.share = async (data) => {
        shared.push(data);
      };
    });
  }
  const name = `Kit ${label} ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  // The Messages button only works once the module script has run.
  await host.waitForLoadState("load");
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return { host, name, link };
}

test("host prints a table tent with an upside-down back and a Letter welcome sign with the full link", async ({ browser }) => {
  const { host, name, link } = await hostWithEvent(browser, "print", "browser");
  await host.getByRole("link", { name: "Print kit" }).click();
  await expect(host.locator(".appbar h1")).toHaveText("Print kit");

  await host.getByRole("link", { name: "Table tent" }).click();
  await expect(host.locator(".sheet .face")).toHaveCount(2);
  await expect(host.locator(".sheet .face").first()).toHaveClass(/flip/);
  await expect(host.locator(".sheet .face").last()).not.toHaveClass(/flip/);
  await expect(host.locator(".sheet .face").last().locator("h2")).toHaveText(name);
  await expect(host.locator(".sheet .face").last().locator(".url")).toContainText(link.replace(/^https?:\/\//, ""));

  await host.getByRole("link", { name: "Welcome sign" }).click();
  await host.getByRole("link", { name: "US Letter" }).click();
  await expect(host).toHaveURL(/layout=a4&paper=letter/);
  const box = await host.locator(".sheet").boundingBox();
  expect(box!.width / box!.height).toBeCloseTo(8.5 / 11, 1);
  await expect(host.locator(".sheet .band")).toHaveText("Share your photos");
  await expect(host.locator(".sheet .how")).toHaveText("Scan to add your photos, no app needed");
  await expect(host.locator(".sheet .url")).toContainText(link.replace(/^https?:\/\//, ""));
});

test("host edits the instruction line and sees it on the table tent", async ({ browser }) => {
  const { host } = await hostWithEvent(browser, "line", "browser");
  await host.getByRole("link", { name: "Print kit" }).click();
  await host.getByRole("link", { name: "Table tent" }).click();
  const field = host.getByLabel("Line telling guests what to do");
  await expect(field).toHaveValue("Scan to add your photos, no app needed");
  await expect(field).toHaveAttribute("maxlength", "60");

  await field.fill("Share your photos of Maya and Theo");
  await host.getByRole("button", { name: "Save" }).click();
  await expect(host).toHaveURL(/layout=tent/);
  await expect(host.locator(".sheet .how")).toHaveCount(2);
  await expect(host.locator(".sheet .how").last()).toHaveText("Share your photos of Maya and Theo");

  await host.reload();
  await expect(host.getByLabel("Line telling guests what to do")).toHaveValue("Share your photos of Maya and Theo");
});

test("host opens the Messages sheet, copies the invite and shares the reminder", async ({ browser }) => {
  const { host, name, link } = await hostWithEvent(browser, "msg", "stub");
  await host.getByRole("button", { name: "Messages" }).click();
  const sheet = host.locator("#messages-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".msg p")).toHaveCount(4);
  await expect(sheet.locator("#msg-thank-you")).toContainText(link);
  const thanks = await sheet.locator("#msg-thank-you").textContent();
  await sheet.getByRole("button", { name: "Copy thank-you" }).click();
  await expect(sheet.getByRole("button", { name: "Copied thank-you" })).toBeVisible();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(thanks);
  await expect(sheet.locator("#msg-invite")).toContainText(name);
  await expect(sheet.locator("#msg-invite")).toContainText("Friday 15 January");
  await expect(sheet.locator("#msg-invite")).toContainText(link);
  await expect(sheet.locator("#msg-reminder")).toContainText(link);
  await expect(sheet.locator("#msg-last-call")).toContainText("Last call for photos!");
  await expect(sheet.locator("#msg-last-call")).toContainText(link);

  const invite = await sheet.locator("#msg-invite").textContent();
  await sheet.getByRole("button", { name: "Copy invite" }).click();
  await expect(sheet.getByRole("button", { name: "Copied invite" })).toBeVisible();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(invite);

  const reminder = await sheet.locator("#msg-reminder").textContent();
  await sheet.getByRole("button", { name: "Share reminder" }).click();
  const shared = await host.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([{ text: reminder }]);
});

test("Messages sheet hides Share when the browser can't share", async ({ browser }) => {
  const { host } = await hostWithEvent(browser, "noshare", "none");
  await host.getByRole("button", { name: "Messages" }).click();
  const sheet = host.locator("#messages-sheet");
  await expect(sheet.getByRole("button", { name: "Copy reminder" })).toBeVisible();
  await expect(sheet.locator(".msg-share")).toHaveCount(4);
  for (const button of await sheet.locator(".msg-share").all()) await expect(button).toBeHidden();
});

test("Messages pick up a password the host just saved, without a reload", async ({ browser }) => {
  const { host } = await hostWithEvent(browser, "pw", "browser");
  // A password comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
  await host.reload();
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Who can join/ }).click();
  await host.getByRole("switch", { name: "Password protect this event" }).check();
  await host.getByLabel("Password", { exact: true }).fill("hunter22");
  await host.getByRole("button", { name: "Save password" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await host.keyboard.press("Escape");
  await goToHostPage(host, "Share");
  await expect(host.getByText("Guests will also need the password")).toBeVisible();

  await host.getByRole("button", { name: "Messages" }).click();
  const sheet = host.locator("#messages-sheet");
  await expect(sheet.locator("#msg-invite")).toContainText("Ask me for the password too.");
  await expect(sheet.locator("#msg-last-call")).toContainText("Ask us for the password.");
  await expect(sheet).not.toContainText("hunter22");
});
