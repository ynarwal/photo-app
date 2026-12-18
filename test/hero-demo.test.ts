import { describe, expect, it } from "vitest";
import { SAMPLES } from "../src/features/demo";
import { FIRST_PHOTO_AFTER_MS, arrivalNews, arrivalSteps, frameCount } from "../src/features/demo/client/_hero-demo";
import { landingPage } from "../src/pages/landing";

function phone(page: string, name: "back" | "phone"): string {
  const start = page.indexOf(`<div class="device ${name}"`);
  return page.slice(start, page.indexOf('<div class="device', start + 1) === -1 ? page.indexOf('<p class="owner"') : page.indexOf('<div class="device', start + 1));
}

describe("sending a photo on the landing page", () => {
  it("shows the photo on the first phone at once and on the second a moment later", () => {
    const steps = arrivalSteps("visitor", false);
    expect(steps.map((step) => step.moment)).toEqual(["front-arrives", "back-arrives"]);
    expect(steps[0]!.afterMs).toBe(0);
    expect(steps[1]!.afterMs).toBeGreaterThan(300);
    expect(steps[1]!.afterMs).toBeLessThanOrEqual(1000);
  });

  it("moves the first phone aside on a narrow screen, before the photo arrives behind it, and brings it back", () => {
    const steps = arrivalSteps("visitor", true);
    expect(steps.map((step) => step.moment)).toEqual(["front-arrives", "front-steps-aside", "back-arrives", "front-returns"]);
    const times = steps.map((step) => step.afterMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("never moves the phones for a photo nobody sent", () => {
    for (const isStacked of [true, false]) {
      expect(arrivalSteps("nobody", isStacked).map((step) => step.moment)).toEqual(["front-arrives", "back-arrives"]);
    }
    expect(FIRST_PHOTO_AFTER_MS).toBeGreaterThanOrEqual(3000);
  });

  it("writes counts like the guest page", () => {
    expect(frameCount(1)).toEqual({ digits: "001", label: "1 photo" });
    expect(frameCount(12)).toEqual({ digits: "012", label: "12 photos" });
    expect(frameCount(1204).digits).toBe("1204");
  });

  it("tells screen readers what arrived, and that their own photo stays with them", () => {
    expect(arrivalNews(12, false)).toBe("The photo is on both phones. The event has 12 photos.");
    expect(arrivalNews(13, true)).toBe("The photo is on both phones. The event has 13 photos. Yours stays on your device.");
  });
});

describe("the two phones before any script runs", () => {
  const page = landingPage(false);

  it("shows the same photos and count on both, with room for the ones to send", () => {
    const tiles = (html: string) => [...html.matchAll(/<figure><img class="thumb loaded" src="([^"]+)"/g)].map((match) => match[1]!);
    const front = tiles(phone(page, "phone"));
    expect(front).toHaveLength(11);
    expect(tiles(phone(page, "back"))).toEqual(front);
    expect([...page.matchAll(/aria-label="11 photos">011</g)]).toHaveLength(2);
    const toSend = [...page.matchAll(/data-src="([^"]+)"/g)].map((match) => match[1]!);
    const next = /data-next="([^"]+)"/.exec(page)![1]!;
    expect(toSend).toHaveLength(3);
    expect([...toSend, next, ...front]).toEqual(SAMPLES.wedding.photos.map((photo) => `/e/demo/photos/${photo.id}/thumb`));
  });

  it("repeats no id, and hides the pictures of phones from screen readers but not the button", () => {
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(page).toContain('<div class="device back" aria-hidden="true">');
    expect(page).toContain('<button type="button" id="add" class="shutter" aria-label="Add photos" aria-expanded="false" aria-controls="hero-picker">');
  });

  it("says a visitor's own photo stays on their device, beside the button, and has nowhere to send it", () => {
    expect(page).toMatch(/Use your own photo<\/button>\s*<p class="own-note" role="status">It stays on your device\.<\/p>/);
    const picker = page.slice(page.indexOf('id="hero-picker"'), page.indexOf("<noscript>"));
    expect(picker).not.toContain("<form");
    expect(picker).not.toMatch(/ name="/);
  });
});
