import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("landing sticky bar", () => {
  it("starts hidden with both actions", () => {
    const html = landingPage(false);
    expect(html).toContain('<div class="sticky-bar" hidden><a class="cta" href="/login?next=/host/new">Create an event</a><a class="cta ghost" href="/demo">Try the sample</a></div>');
  });

  it("points a signed-in host at their events", () => {
    expect(landingPage(true)).toContain('<div class="sticky-bar" hidden><a class="cta" href="/host">Your events</a>');
  });
});
