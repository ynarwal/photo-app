import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("landing hero tabs", () => {
  it("offers Wedding first and selected, then Trip and Birthday, hidden until script runs", () => {
    const page = landingPage(false);
    const tabs = page.slice(page.indexOf('class="hero-tabs"'), page.indexOf('class="how"'));
    expect(tabs).toContain("hidden");
    expect(tabs.indexOf("Wedding")).toBeLessThan(tabs.indexOf("Trip"));
    expect(tabs).toContain('aria-pressed="true" data-name="Maya &#38; Theo&#39;s wedding"');
    expect(tabs).toContain('data-name="Lisbon trip"');
    expect(tabs).toContain('data-name="Sam turns 30"');
    expect(page).toContain("<h1>Maya &#38; Theo&#39;s wedding</h1>");
  });
});
