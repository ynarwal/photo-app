import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "./test";
import { addPhoto, hostEvent, type HostEvent } from "./host-event";
import { runSql } from "./worker";

// The offline copy would answer for the logo before the stand-in below does.
test.use({ serviceWorkers: "block" });

const THEME = {
  appName: "Hooli Photos",
  colours: {
    light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "soft",
  header: "rule",
  logo: "hooli.png",
};

// A wide logo, as most are, so its size on the page is the one a host would see.
async function wideLogo(page: Page): Promise<Buffer> {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 200;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#0b3d91";
    context.fillRect(0, 0, 600, 200);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(encoded, "base64");
}

// A paid company event, signed in as a member, whose logo and photos the test answers for.
async function companyEvent(browser: Browser, wanted: { name: string; viewport?: { width: number; height: number } }): Promise<HostEvent & { logoSrc: string }> {
  const event = await hostEvent(browser, wanted);
  const company = `Hooli ${randomBytes(4).toString("hex")}`;
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${company}', 0)`);
  const siteId = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${company}'`))[0].results[0].id as number;
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos-${siteId}.hooli.test', ${siteId}, 1);
     INSERT INTO site_members (site_id, email, created_at) SELECT ${siteId}, host_email, 0 FROM events WHERE id = ${event.id};
     INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (${siteId}, 1, '${JSON.stringify(THEME)}', 0);
     UPDATE events SET site_id = ${siteId} WHERE id = ${event.id}`,
  );
  const logoSrc = `${event.path}/theme/${THEME.logo}`;
  const picture = await wideLogo(event.host);
  await event.host.route(`**${logoSrc}`, (route) => route.fulfill({ contentType: "image/png", body: picture }));
  await event.host.route(`**${event.path}/photos/**`, (route) => route.fulfill({ contentType: "image/png", body: picture }));
  return { ...event, logoSrc };
}

const naturalWidth = (logo: Locator) => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth);

test("under the company's line and beside a cover, its logo has 3px corners and sits closer to the name than to the cover", async ({ browser }) => {
  const { host, id, path, logoSrc } = await companyEvent(browser, { name: "Hooli launch", viewport: { width: 390, height: 800 } });
  const photo = addPhoto(id, "Cleo");
  runSql(`UPDATE events SET cover_photo_id = '${photo}' WHERE id = ${id}`);
  await host.goto(path);

  const cover = host.locator("#top #cover-open");
  const logo = host.locator("#top .band-logo");
  const name = host.locator("#top h1");
  await expect(cover).toBeVisible();
  await expect(host.locator("#top")).toHaveCSS("border-top", "4px solid rgb(11, 61, 145)");
  await expect(logo).toHaveAttribute("src", logoSrc);
  await expect.poll(() => naturalWidth(logo)).toBe(600);
  await expect(logo).toHaveCSS("border-radius", "3px");
  await expect(cover.locator("img")).toHaveCSS("border-radius", "50%");

  const coverBox = (await cover.boundingBox())!;
  const logoBox = (await logo.boundingBox())!;
  const nameBox = (await name.boundingBox())!;
  expect(logoBox.height).toBeLessThanOrEqual(28);
  const gapFromCover = logoBox.x - (coverBox.x + coverBox.width);
  const gapToName = nameBox.x - (logoBox.x + logoBox.width);
  expect(gapFromCover).toBeGreaterThanOrEqual(16);
  expect(gapFromCover).toBeGreaterThanOrEqual(gapToName * 2);
});

test("the slideshow of a paid company event shows its logo while waiting and next to the QR code", async ({ browser }) => {
  const { host, id, path, logoSrc } = await companyEvent(browser, { name: "Hooli screen", viewport: { width: 1280, height: 720 } });
  await host.goto(`${path}/slideshow`);
  await expect(host.getByText("Waiting for photos")).toBeVisible();
  const waitingLogo = host.locator("#empty .logo");
  await expect(waitingLogo).toBeVisible();
  await expect(waitingLogo).toHaveAttribute("src", logoSrc);
  await expect.poll(() => naturalWidth(waitingLogo)).toBe(600);
  await expect(host.locator("#empty .qr")).toBeInViewport({ ratio: 1 });

  addPhoto(id, "Cleo");
  await host.reload();
  await expect(host.locator("#stage img.on")).toHaveCount(1);
  const cornerLogo = host.locator("#join .logo");
  await expect(cornerLogo).toBeVisible();
  await expect(cornerLogo).toHaveAttribute("src", logoSrc);
  await expect(host.locator("#join .name")).toHaveText("Hooli screen");
  await expect(host.locator("#join .qr")).toBeInViewport({ ratio: 1 });
});

test("the print kit of a paid company event shows its logo on every sheet without pushing the QR code or link off", async ({ browser }) => {
  const name = "The long awaited wedding of Alexandra and Maximilian Hooli";
  const { host, id, logoSrc } = await companyEvent(browser, { name, viewport: { width: 390, height: 800 } });
  const isInside = async (inner: Locator, outer: Locator) => {
    const a = (await inner.boundingBox())!;
    const b = (await outer.boundingBox())!;
    return a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
  };

  for (const media of ["screen", "print"] as const) {
    await host.emulateMedia({ media });
    for (const [layout, logos] of [["a6", 1], ["tent", 2], ["a4", 1]] as const) {
      await host.goto(`/host/events/${id}/cards?layout=${layout}`);
      const sheet = host.locator(".sheet");
      await expect(sheet.locator(".logo")).toHaveCount(logos);
      for (const logo of await sheet.locator(".logo").all()) {
        await expect(logo).toHaveAttribute("src", logoSrc);
        await expect.poll(() => naturalWidth(logo)).toBe(600);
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
