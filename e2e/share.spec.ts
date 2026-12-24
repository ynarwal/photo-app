import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const WIDTH = 200;

test.use({ viewport: { width: WIDTH, height: 740 } });

test("host sees Share only when the browser can share, and the QR fits the screen", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'share-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: WIDTH, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Share party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  await expect(card.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Share" })).toBeHidden();
  await card.getByRole("button", { name: "Show QR code" }).click();
  const qr = await host.locator(".qr svg").boundingBox();
  expect(qr!.width).toBeLessThanOrEqual(WIDTH);

  await host.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.share = async (data) => {
      shared.push(data);
    };
  });
  await host.reload();
  const link = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await card.getByRole("button", { name: "Share" }).click();
  const shared = await host.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([{ title: name, text: name, url: link }]);
});

test("host downloads the event's QR code as an SVG", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'qrfile-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`QR file ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await host.getByRole("button", { name: "Show QR code" }).click();
  const downloadStarted = host.waitForEvent("download");
  await host.getByRole("link", { name: "Download QR code" }).click();
  const download = await downloadStarted;
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
});

test("host downloads the event's QR code as a PNG named after the event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'qrpng-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Anna and Ben ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await host.getByRole("button", { name: "Show QR code" }).click();
  const downloadStarted = host.waitForEvent("download");
  await host.getByRole("button", { name: "Download QR as PNG" }).click();
  const download = await downloadStarted;
  expect(download.suggestedFilename()).toBe(`anna-and-ben-${RUN}-qr.png`.toLowerCase());
});

test("tapping the short link shows the full link, and tapping again shortens it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'expand-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 390, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Expand ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const linkText = host.locator("section.event .link");
  const link = await linkText.evaluate((el) => (el as HTMLElement).dataset.link!);
  const short = (await linkText.textContent())!;
  expect(short).toContain("…");
  await linkText.click();
  await expect(linkText).toHaveText(link);
  await linkText.click();
  await expect(linkText).toHaveText(short);
});

for (const scheme of ["light", "dark"] as const) {
  test(`QR tile is white in ${scheme} mode and Copy puts the full link on the clipboard`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tile-${scheme}-${RUN}@example.com', ${Date.now() + 3600_000})`;
    runSql(sql);
    const context = await browser.newContext({ viewport: { width: 390, height: 740 }, colorScheme: scheme });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(`Tile ${scheme} ${RUN}`);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByRole("button", { name: "Create event" }).click();
    const card = host.locator("section.event");
    await card.getByRole("button", { name: "Show QR code" }).click();
    await expect(host.locator(".qr .tile")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await host.getByRole("button", { name: "Close" }).click();

    const link = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);
    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(host.getByRole("status")).toHaveText("Copied");
    expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(link);
  });
}

test("the share card shows the QR code beside the link, with Copy link in view, on a phone and a laptop", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'sharecard-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Card party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();

  const card = host.locator(".sharecard");
  for (const [width, size] of [[360, 124], [1280, 172]] as const) {
    await host.setViewportSize({ width, height: 800 });
    const qr = card.locator(".share-qr");
    await expect(qr).toBeVisible();
    const qrBox = (await qr.boundingBox())!;
    const linkBox = (await card.locator(".link").boundingBox())!;
    expect(qrBox.width).toBeCloseTo(size, 0);
    expect(linkBox.x).toBeGreaterThanOrEqual(qrBox.x + qrBox.width);
    expect(linkBox.y).toBeLessThan(qrBox.y + qrBox.height);
    await expect(card.getByRole("button", { name: "Copy link" })).toHaveText("Copy link");
    expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("the host is told when a link or a message couldn't be copied", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `No clipboard ${RUN}` });
  await host.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
  });
  await host.goto(`/host/events/${id}`);
  await host.getByRole("button", { name: "Copy link" }).click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t copy the link.");

  await host.locator("#messages").click();
  await host.locator(".msg-copy").first().click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t copy the message.");
  await expect(host.locator(".msg-copy").first()).toContainText("Copy ");
});
