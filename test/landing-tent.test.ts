import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("landing table tent", () => {
  it("shows the sample event's name, QR code and link", () => {
    const page = landingPage(false);
    const tent = page.slice(page.indexOf('class="tent"'), page.indexOf('class="print-note"'));
    expect(tent).toContain("<h3>Maya &#38; Theo&#39;s wedding</h3>");
    expect(tent).toContain("<svg");
    expect(tent).toContain("photos.ynarwal.com/e/demo");
    expect(tent).toContain("Scan to add your photos, no app needed");
  });
});
