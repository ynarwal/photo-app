import { distinct } from "../worker";
import { expect, test } from "../test";
import { BASE_URL, PNG, RUN, signedInHost } from "./helpers";
import { joinAs } from "../join";
import { goToHostPage } from "../host-pages";

const WIDTHS = [
  { name: "phone", width: 390, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
];

test("#146 toolbar, photo grid and cover picker lay out cleanly", async ({ browser, page }) => {
  const host = await signedInHost(browser, "reg146");
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Reg 146 ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const eventPath = new URL(host.url()).pathname;
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link, BASE_URL).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#status")).toHaveText("All 2 uploaded");

  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(new URL(link, BASE_URL).pathname);
    await expect(page.locator("button.open")).toHaveCount(2);

    const heights = await page.locator("#toolbar").evaluate((bar) =>
      [...bar.querySelectorAll("select, button, input")].filter((e) => (e as HTMLElement).offsetHeight > 0).map((e) => (e as HTMLElement).getBoundingClientRect().height),
    );
    expect(heights.length).toBeGreaterThan(0);
    for (const h of heights) expect(h, size.name).toBeLessThanOrEqual(48);

    const tiles = await page.locator("#grid img").evaluateAll((imgs) =>
      imgs.map((img) => {
        (img as HTMLImageElement).loading = "eager";
        return img as HTMLImageElement;
      }).map((img) => ({ complete: img.complete, width: img.naturalWidth })),
    );
    expect(tiles.length, size.name).toBe(2);
    await expect.poll(() => page.locator("#grid img").evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)), size.name).toBe(true);

    const tracks = await page.locator("#roll").evaluate((el) => {
      const widths = getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat);
      return { sum: widths.reduce((a, b) => a + b, 0) + 2 * (widths.length - 1), width: el.getBoundingClientRect().width };
    });
    expect(Math.abs(tracks.sum - tracks.width), size.name).toBeLessThan(2);
  }

  for (const size of WIDTHS) {
    await host.setViewportSize({ width: size.width, height: size.height });
    await host.goto(eventPath);
    await goToHostPage(host, "Guest page");
    await host.getByRole("button", { name: /^Welcome note/ }).click();
    await host.locator("#cover-change").click();
    const tiles = host.locator("#cover-grid .tile");
    await expect(tiles).toHaveCount(2);
    const boxes = await tiles.evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        return { w: Math.round(box.width), h: Math.round(box.height) };
      }),
    );
    for (const b of boxes) {
      expect(b.w, size.name).toBe(boxes[0]!.w);
      expect(b.h, size.name).toBe(boxes[0]!.w);
    }
  }
});
