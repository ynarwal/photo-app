import { expect, test } from "@playwright/test";
import { BASE_URL, PNG, RUN, signedInHost } from "./helpers";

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
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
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

    const tracks = await page.locator("#grid").evaluate((el) => {
      const widths = getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat);
      return { sum: widths.reduce((a, b) => a + b, 0) + 2 * (widths.length - 1), width: el.getBoundingClientRect().width };
    });
    expect(Math.abs(tracks.sum - tracks.width), size.name).toBeLessThan(2);
  }

  for (const size of WIDTHS) {
    await host.setViewportSize({ width: size.width, height: size.height });
    await host.goto(eventPath);
    const labels = host.locator(".covers .pick");
    expect(await labels.count()).toBe(3);
    const boxes = await labels.evaluateAll((els) =>
      els.map((el) => {
        const textHeight = (node: Element) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect().height;
        };
        const text = el.querySelector(".none");
        const tile = (el.querySelector("img, .none") as HTMLElement).getBoundingClientRect();
        return { w: Math.round(tile.width), h: Math.round(tile.height), textHeight: text ? textHeight(text) : 0 };
      }),
    );
    for (const b of boxes) {
      expect(b.w, size.name).toBe(boxes[0]!.w);
      expect(b.h, size.name).toBe(boxes[0]!.w);
    }
    expect(boxes[0]!.textHeight, `${size.name}: None label wraps`).toBeLessThan(30);
  }
});
