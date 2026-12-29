import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("the script that loads each section's own script", () => {
  it("marks a section ready only once its script has run, and unscripted when it fails", () => {
    const page = landingPage(false);
    expect(page).toContain(`import(section.dataset.nearbyScript)\n  .then(() => section.setAttribute("data-script-ready", ""), () => setScripted(section, false));`);
  });
});
