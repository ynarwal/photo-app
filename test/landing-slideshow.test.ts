import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("landing slideshow frame", () => {
  it("shows the sample event’s name and QR code and links to the sample", () => {
    const page = landingPage(false);
    const start = page.indexOf('class="slide-frame"');
    const frame = page.slice(start, page.indexOf('</a>', start));
    expect(frame).toContain('href="/demo"');
    expect(frame).toContain('<b data-say="name">Maya &#38; Theo’s wedding</b>');
    expect(frame).toContain("<svg");
  });
});
