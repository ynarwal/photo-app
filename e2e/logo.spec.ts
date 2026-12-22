import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Locator } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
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

  await goToHostPage(host, "Look");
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

test("beside a cover, the band logo has 3px corners and sits closer to the name than to the cover", async ({ browser }) => {
  const email = `logo-cover-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Logo cover ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const shareToken = path.split("/")[2]!;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${shareToken}'`);
  await host.reload();

  await goToHostPage(host, "Look");
  await host.locator("#logo-change").click();
  await host.locator("#logo-sheet input[type=file]").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: PNG }]);
  await host.getByRole("button", { name: "Add logo" }).click();
  await expect(host.locator("#logo-change .value")).toHaveText("Added");

  const guest = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await guest.goto(path);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("button.open")).toHaveCount(1);
  runSql(`UPDATE events SET cover_photo_id = (SELECT id FROM photos WHERE photos.event_id = events.id) WHERE share_token = '${shareToken}'`);
  await guest.reload();

  const cover = guest.locator("#top #cover-open");
  const logo = guest.locator("#top .band-logo");
  const name = guest.locator("#top h1");
  await expect(cover).toBeVisible();
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(logo).toHaveCSS("border-radius", "3px");
  await expect(cover.locator("img")).toHaveCSS("border-radius", "50%");

  const coverBox = (await cover.boundingBox())!;
  const logoBox = (await logo.boundingBox())!;
  const nameBox = (await name.boundingBox())!;
  const gapFromCover = logoBox.x - (coverBox.x + coverBox.width);
  const gapToName = nameBox.x - (logoBox.x + logoBox.width);
  expect(gapFromCover).toBeGreaterThanOrEqual(16);
  expect(gapFromCover).toBeGreaterThanOrEqual(gapToName * 2);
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
  await goToHostPage(host, "Look");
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

test("the print kit of a paid event shows its logo on every sheet without pushing the QR code or link off", async ({ browser }) => {
  const email = `logo-kit-${RUN}@example.com`;
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const hostContext = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();

  const name = `The long awaited wedding of Alexandra and Maximilian ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const shareToken = new URL(link).pathname.split("/")[2]!;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${shareToken}'`);
  await host.reload();

  // A wide logo, as most are, so its size on the sheet is the one a host would see.
  const wideLogo = await host.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 200;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#c2185b";
    context.fillRect(0, 0, 600, 200);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  const eventPath = new URL(host.url()).pathname;
  await goToHostPage(host, "Look");
  await host.locator("#logo-change").click();
  await host.locator("#logo-sheet input[type=file]").setInputFiles([{ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(wideLogo, "base64") }]);
  await host.getByRole("button", { name: "Add logo" }).click();
  await expect(host.locator("#logo-change .value")).toHaveText("Added");
  const cardsPath = `${eventPath}/cards`;
  expect(cardsPath).toMatch(/^\/host\/events\/\d+\/cards$/);

  const logoSrc = new RegExp(`^/e/${shareToken}/logo/[0-9a-f]{32}$`);
  const isInside = async (inner: Locator, outer: Locator) => {
    const a = (await inner.boundingBox())!;
    const b = (await outer.boundingBox())!;
    return a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
  };

  for (const media of ["screen", "print"] as const) {
    await host.emulateMedia({ media });
    for (const [layout, logos] of [["a6", 1], ["tent", 2], ["a4", 1]] as const) {
      await host.goto(`${cardsPath}?layout=${layout}`);
      const sheet = host.locator(".sheet");
      await expect(sheet.locator(".logo")).toHaveCount(logos);
      for (const logo of await sheet.locator(".logo").all()) {
        await expect(logo).toHaveAttribute("src", logoSrc);
        await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(600);
        const box = (await logo.boundingBox())!;
        expect(box.width, `${layout} logo on ${media}`).toBeGreaterThan(8);
        expect(await isInside(logo, sheet), `${layout} logo on ${media}`).toBe(true);
      }
      for (const face of await sheet.locator(".face").all()) {
        await expect(face.locator("h2")).toHaveText(name);
        for (const part of [".qr", ".how", ".url"]) expect(await isInside(face.locator(part), face), `${layout} ${part} on ${media}`).toBe(true);
      }
    }
  }
});
