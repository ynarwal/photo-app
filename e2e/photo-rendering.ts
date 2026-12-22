import { expect, type Locator, type Page } from "./test";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, type Shot } from "./photo-journey";
import { expectRightColours, FORMATS, lookAt, photoFile, type Region, UNLABELLED_P3_CORNERS } from "./photo-formats";
import { type TestServer } from "./worker";

// What the browser really paints: every format in the grid and in the viewer, read back from screenshots.

export const RENDERING_TIMEOUT_MS = 150_000;
const UPLOAD_TIMEOUT_MS = 60_000;

const ODD_SHAPES = [
  { name: "panorama.jpg", width: 3000, height: 600 },
  { name: "long-screenshot.jpg", width: 600, height: 2400 },
  { name: "tiny.jpg", width: 40, height: 30 },
];

// The same four coloured squares as the files in e2e/photos, at a shape no file there has.
async function drawSquares(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    (size) => {
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d")!;
      const colours = ["#d03030", "#30a040", "#3050d0", "#e0c030"];
      colours.forEach((colour, i) => {
        context.fillStyle = colour;
        context.fillRect((i % 2) * (size.width / 2), Math.floor(i / 2) * (size.height / 2), size.width / 2, size.height / 2);
      });
      return canvas.toDataURL("image/jpeg", 0.95).split(",")[1]!;
    },
    { width, height },
  );
  return Buffer.from(base64, "base64");
}

async function everyPhoto(page: Page): Promise<{ photos: Shot[]; ratios: number[] }> {
  const formats = FORMATS.filter((format, i) => FORMATS.findIndex((other) => other.file === format.file) === i);
  const photos: Shot[] = formats.map((format) => ({ name: format.pickedAs, mimeType: format.mimeType, buffer: photoFile(format.file) }));
  for (const { name, width, height } of ODD_SHAPES) {
    photos.push({ name, mimeType: "image/jpeg", buffer: await drawSquares(page, width, height) });
  }
  const formatRatios = formats.map((format) => (format.shape === "wide" ? 4 / 3 : 3 / 4));
  const oddRatios = ODD_SHAPES.map(({ width, height }) => width / height);
  return { photos, ratios: [...formatRatios, ...oddRatios] };
}

async function hasPainted(img: Locator): Promise<boolean> {
  return img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
}

// The middle of the screen, clear of the bars that float over the grid.
async function moveToMiddle(tile: Locator): Promise<void> {
  await tile.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
}

async function expectGridPaints(page: Page, count: number, colours?: number[][]): Promise<void> {
  const tiles = page.locator("#grid button.open");
  await expect(tiles).toHaveCount(count);
  for (let i = 0; i < count; i++) {
    const tile = tiles.nth(i);
    await moveToMiddle(tile);
    await expect.poll(() => hasPainted(tile.locator("img"))).toBe(true);
    await expect(tile.locator("img")).toHaveCSS("opacity", "1");
    expectRightColours(await lookAt(page, await tile.screenshot(), "image/png"), `Tile ${i + 1} of ${count}`, colours);
  }
}

type Box = { left: number; top: number; right: number; bottom: number };

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
}

async function expectTidyGrid(page: Page): Promise<void> {
  const { boxes, screenWidth, pageWidth } = await page.evaluate(() => ({
    boxes: [...document.querySelectorAll("#grid button.open img")].map((img) => {
      const { left, top, right, bottom } = img.getBoundingClientRect();
      return { left, top, right, bottom };
    }),
    screenWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
  }));
  expect(pageWidth, "the page doesn't scroll sideways").toBeLessThanOrEqual(screenWidth);
  const width = boxes[0]!.right - boxes[0]!.left;
  boxes.forEach((box, i) => {
    expect(Math.abs(box.right - box.left - width), `tile ${i + 1} is as wide as the first`).toBeLessThanOrEqual(1);
    expect(Math.abs(box.bottom - box.top - width), `tile ${i + 1} is square`).toBeLessThanOrEqual(1);
    expect(box.left, `tile ${i + 1} starts on the screen`).toBeGreaterThanOrEqual(-1);
    expect(box.right, `tile ${i + 1} ends on the screen`).toBeLessThanOrEqual(screenWidth + 1);
    const covered = boxes.findIndex((other, j) => j > i && overlaps(box, other));
    expect(covered, `tile ${i + 1} covers no other tile`).toBe(-1);
  });
}

const RATIO_TOLERANCE = 0.03;
// On a computer the viewer's controls lie over the photo until they fade, so the picture is taken without them.
const COMPUTER_WIDTH = 900;
const WITHOUT_CONTROLS = "#viewer-bar, #viewer .step, #viewer .round { visibility: hidden !important; }";

type Painted = { region: Region; ratio: number; roomLeft: number };

// Where the photo is painted inside its element, which is bigger when the shapes differ, and how much room it leaves there.
function paintedArea(img: Locator): Promise<Painted> {
  return img.evaluate((el: HTMLImageElement) => {
    const { naturalWidth, naturalHeight, clientWidth, clientHeight } = el;
    const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight);
    const width = (naturalWidth * scale) / clientWidth;
    const height = (naturalHeight * scale) / clientHeight;
    const slide = el.parentElement!;
    return {
      region: { x: (1 - width) / 2, y: (1 - height) / 2, width, height },
      ratio: naturalWidth / naturalHeight,
      roomLeft: Math.max(slide.clientWidth - clientWidth, slide.clientHeight - clientHeight),
    };
  });
}

// Each photo is whole, with no border of its own, and as big as its place on the screen allows.
async function expectViewerPaints(page: Page, ratios: number[], colours?: number[][]): Promise<void> {
  const full = page.locator("#full");
  const isComputer = page.viewportSize()!.width >= COMPUTER_WIDTH;
  const shownRatios: number[] = [];
  for (let i = 0; i < ratios.length; i++) {
    const tile = page.locator("#grid button.open").nth(i);
    await moveToMiddle(tile);
    await tile.click();
    await expect(page.locator("#viewer")).toBeVisible();
    await expect.poll(() => hasPainted(full)).toBe(true);
    await expect(full).toHaveCSS("opacity", "1");
    const what = `Photo ${i + 1} of ${ratios.length} in the viewer`;
    const { region, ratio, roomLeft } = await paintedArea(full);
    const picture = await full.screenshot(isComputer ? { style: WITHOUT_CONTROLS } : {});
    expectRightColours(await lookAt(page, picture, "image/png", region), what, colours);
    expect(roomLeft, `${what} uses all the room it has`).toBeLessThanOrEqual(1);
    shownRatios.push(ratio);
    await page.keyboard.press("Escape");
    await expect(page.locator("#viewer")).toBeHidden();
  }
  const expected = ratios.toSorted((a, b) => a - b);
  shownRatios.sort((a, b) => a - b).forEach((ratio, i) => {
    expect(Math.abs(ratio / expected[i]! - 1), `photos keep their shape, uncropped: ${shownRatios.join(", ")}`).toBeLessThan(RATIO_TOLERANCE);
  });
}

async function addEveryPhoto(page: Page, server: TestServer): Promise<{ path: string; ratios: number[] }> {
  const { photos, ratios } = await everyPhoto(page);
  const path = createEvent(server);
  await closeHomeScreenOffer(page);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(photos);
  await expectAllAdded(page, photos.length, UPLOAD_TIMEOUT_MS);
  return { path, ratios };
}

export async function showEveryPhoto(page: Page, server: TestServer): Promise<void> {
  const { ratios } = await addEveryPhoto(page, server);
  await expectGridPaints(page, ratios.length);
  await page.reload();
  await expectGridPaints(page, ratios.length);
  await expectTidyGrid(page);
  await expectViewerPaints(page, ratios);
}

export async function showOnOtherBrowsers(page: Page, server: TestServer, otherPages: Page[]): Promise<void> {
  const { path, ratios } = await addEveryPhoto(page, server);
  for (const other of otherPages) {
    await other.goto(server.url + path);
    await expectGridPaints(other, ratios.length, UNLABELLED_P3_CORNERS);
    await expectTidyGrid(other);
    await expectViewerPaints(other, ratios, UNLABELLED_P3_CORNERS);
  }
}
