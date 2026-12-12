import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("the sample slideshow", () => {
  it("is a noindex page with the sample name, a QR code and sample photos, and is not the live photo list", async () => {
    const res = await exports.default.fetch("https://example.com/e/demo/slideshow");
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('<meta name="robots" content="noindex"');
    expect(html).toContain("Theo's wedding");
    expect(html).toContain("<svg");
    expect(html).toContain("data-sample-ids=");
    expect((await exports.default.fetch("https://example.com/e/demo/slideshow/photos")).status).toBe(404);
    expect((await exports.default.fetch("https://example.com/e/demo/slideshow", { method: "POST" })).status).toBe(404);
  });
});
