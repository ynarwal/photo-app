import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("thumbnails are drawn in Display P3 where the browser supports it", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('p3-${RUN}@example.com', 'P3 ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Pia ${RUN}`);

  const supportsP3 = await page.evaluate(() => {
    const context = new OffscreenCanvas(1, 1).getContext("2d", { colorSpace: "display-p3" });
    return context?.getContextAttributes().colorSpace === "display-p3";
  });
  test.skip(!supportsP3, "this browser has no Display P3 canvas");

  const jpeg = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      canvas.getContext("2d")!.fillRect(0, 0, 400, 300);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/jpeg"));
      return [...new Uint8Array(await blob.arrayBuffer())];
    }),
  );
  await page.locator("#pick").setInputFiles([{ name: "p3.jpg", mimeType: "image/jpeg", buffer: jpeg }]);
  const thumb = page.locator("#grid figure:not(.uploading) button.open img");
  await expect(thumb).toHaveAttribute("src", /\/photos\/[^/]+\/thumb$/);

  // Chromium embeds the canvas's colour profile in the JPEG it encodes.
  const src = (await thumb.getAttribute("src"))!;
  const bytes = await (await page.request.get(src)).body();
  // The profile name is UTF-16, so drop the zero bytes between its letters.
  expect(bytes.toString("latin1").replaceAll("\0", "")).toContain("Display P3");
});
