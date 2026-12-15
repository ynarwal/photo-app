import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host of a paid event adds a logo and guests see it in the band", async ({ browser }) => {
  const email = `logo-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Logo ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const shareToken = new URL(link).pathname.split("/")[2]!;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${shareToken}'`);
  await host.reload();

  await expect(host.locator("#logo-change .value")).toHaveText("None");
  await host.locator("#logo-change").click();
  await host.locator("#logo-sheet input[type=file]").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: PNG }]);
  await host.getByRole("button", { name: "Add logo" }).click();
  await expect(host.locator("#logo-change .value")).toHaveText("Added");

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await joinAs(guest, "Cleo");
  const logo = guest.locator("#top .band-logo");
  await expect(logo).toHaveAttribute("src", new RegExp(`^/e/${shareToken}/logo/[0-9a-f]{32}$`));
  await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(guest.locator("#top h1")).toHaveText(`Logo ${RUN}`);

  const src = (await logo.getAttribute("src"))!;
  const stranger = await browser.newContext();
  const refused = await stranger.request.get(new URL(src.replace(shareToken, randomBytes(16).toString("hex")), BASE_URL).href);
  expect(refused.status()).toBe(404);
});

test("the slideshow of a paid event shows its logo while waiting and next to the QR code", async ({ browser }) => {
  const email = `logo-show-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Logo show ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const shareToken = path.split("/")[2]!;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${shareToken}'`);

  const screen = await (await browser.newContext()).newPage();
  await screen.goto(`${path}/slideshow`);
  await expect(screen.getByText("Waiting for photos")).toBeVisible();
  await expect(screen.locator(".logo")).toHaveCount(0);

  await host.reload();
  await host.locator("#logo-change").click();
  await host.locator("#logo-sheet input[type=file]").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: PNG }]);
  await host.getByRole("button", { name: "Add logo" }).click();
  await expect(host.locator("#logo-change .value")).toHaveText("Added");

  const logoSrc = new RegExp(`^/e/${shareToken}/logo/[0-9a-f]{32}$`);
  await screen.reload();
  const waitingLogo = screen.locator("#empty .logo");
  await expect(waitingLogo).toBeVisible();
  await expect(waitingLogo).toHaveAttribute("src", logoSrc);
  await expect.poll(() => waitingLogo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(screen.locator("#empty .qr")).toBeInViewport({ ratio: 1 });

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(1);

  await screen.reload();
  await expect(screen.locator("#stage img.on")).toHaveAttribute("src", new RegExp(`^${path}/photos/[0-9a-f-]{36}/display$`));
  const cornerLogo = screen.locator("#join .logo");
  await expect(cornerLogo).toBeVisible();
  await expect(cornerLogo).toHaveAttribute("src", logoSrc);
  await expect(screen.locator("#join .name")).toHaveText(`Logo show ${RUN}`);
  await expect(screen.locator("#join .qr")).toBeInViewport({ ratio: 1 });
});
