import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

// An APP1 segment holding one EXIF tag: Orientation = 6 (rotate 90° clockwise to display).
const EXIF_ORIENTATION_6 = Buffer.from(
  "ffe1" + "0022" + "457869660000" + "4d4d002a00000008" + "0001" + "011200030000000100060000" + "00000000",
  "hex",
);

test("a photo with EXIF orientation 6 gets a portrait thumbnail", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('orient-${RUN}@example.com', 'Orient ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Ora ${RUN}`);

  // A landscape 400x300 JPEG, then tagged as orientation 6 so it should display as portrait.
  const plain = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      canvas.getContext("2d")!.fillRect(0, 0, 400, 300);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/jpeg"));
      return [...new Uint8Array(await blob.arrayBuffer())];
    }),
  );
  const tagged = Buffer.concat([plain.subarray(0, 2), EXIF_ORIENTATION_6, plain.subarray(2)]);

  await page.locator("#pick").setInputFiles([{ name: "turned.jpg", mimeType: "image/jpeg", buffer: tagged }]);
  const thumb = page.locator("#grid figure:not(.uploading) button.open img");
  await expect(thumb).toHaveAttribute("src", /\/photos\/[^/]+\/thumb$/);

  const src = (await thumb.getAttribute("src"))!;
  const bytes = await (await page.request.get(src)).body();
  const size = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
    return { width: bitmap.width, height: bitmap.height };
  }, [...bytes]);
  expect(size.height).toBeGreaterThan(size.width);
});
