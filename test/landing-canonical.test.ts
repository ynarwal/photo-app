import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { GUEST_LIMITS, PHOTO_LIMITS } from "../src/features/plans";
import { landingPage } from "../src/pages/landing";

describe("landing search tags", () => {
  it("has a canonical link from the origin and a fuller description", () => {
    const page = landingPage(false, "https://photos.example.com");
    expect(page).toContain('<link rel="canonical" href="https://photos.example.com/">');
    const description = /<meta name="description" content="([^"]*)">/.exec(page)![1]!;
    expect(description.length).toBeGreaterThan(120);
    expect(description.length).toBeLessThan(180);
    expect(description).toMatch(/free/i);
    expect(description).toContain(`Free for up to ${GUEST_LIMITS.free} guests and ${PHOTO_LIMITS.free.toLocaleString("en")} photos.`);
    expect(description).not.toContain("No cap on photos");
    expect(description).not.toContain("No cap on photos or guests");
    expect(description).toContain("no app");
  });

  it("uses the request's origin when served", async () => {
    const response = await exports.default.fetch("https://example.com/?x=1");
    expect(await response.text()).toContain('<link rel="canonical" href="https://example.com/">');
  });
});
