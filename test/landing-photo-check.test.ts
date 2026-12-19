import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS } from "../src/features/demo";
import { OPENING, decide, sendPhoto, sendStatue } from "../src/features/demo/client/_photo-check-demo";
import { landingPage } from "../src/pages/landing";
import { landingSample } from "../src/pages/landing-demo";

function section(page: string): string {
  const start = page.indexOf('<section class="photo-check demo"');
  expect(start).toBeGreaterThan(page.indexOf('<section class="access demo"'));
  return page.slice(start, page.indexOf("</section>", start));
}

describe("the landing page's demo of the AI photo check", () => {
  it("puts the statue on the big screen only once the host approves it", () => {
    expect(OPENING).toEqual({ statue: "waiting", onScreen: "photo" });
    expect(decide(OPENING, "approved")).toEqual({ check: { statue: "approved", onScreen: "statue" }, news: "Approved. The statue is on the big screen." });
    expect(decide(OPENING, "deleted")).toEqual({ check: { statue: "deleted", onScreen: "photo" }, news: "Deleted. The room won’t see the statue." });
  });

  it("makes the statue wait again each time it is sent, even when it was on the screen", () => {
    const { check, news } = sendStatue("Priya");
    expect(check).toEqual(OPENING);
    expect(news).toBe("Priya’s photo of a statue may show nudity, so it waits for you. Approve it or delete it.");
  });

  it("shows an ordinary photo straight away and leaves the statue where it was", () => {
    const { check } = decide(OPENING, "approved");
    expect(sendPhoto(check, "Priya")).toEqual({ check: { statue: "approved", onScreen: "photo" }, news: "Priya’s photo is on the big screen." });
    expect(sendPhoto(OPENING, "Priya").check.statue).toBe("waiting");
  });

  it("shows the statue already waiting before any script runs, with nothing to tap", () => {
    const html = section(landingPage(false));
    expect(html).toContain('data-statue="waiting" data-on-screen="photo"');
    expect(html).toContain('<span class="paid-tag">Paid</span>');
    expect(html).toContain("<small>May show nudity</small>");
    expect(html).toMatch(/<div class="check-slide"><img [^>]+><svg class="statue" [^>]*preserveAspectRatio="xMidYMid meet"/);
    expect(html).toContain("<noscript><span>One waits for you</span></noscript>");
    expect(html.match(/class="check-phone[^"]*" inert>/g)).toHaveLength(2);
    expect(html).toMatch(/data-nearby-script="\/assets\/photo-check-demo\.[0-9a-f]{16}\.js"/);
  });

  it("says that AI can be wrong and never that it blocks or catches everything", () => {
    const html = section(landingPage(false));
    expect(html).toContain("It can make mistakes");
    expect(html).not.toMatch(/block|catch|every|always|never/i);
  });

  it("uses a photo and a guest from the chosen kind of event", () => {
    for (const kind of SAMPLE_KINDS) {
      const { photos, wide } = landingSample(kind);
      const photo = photos[wide[0]!]!;
      const html = section(landingPage(false, undefined, kind));
      expect(html, kind).toContain(`<img src="${photo.src}/display"`);
      expect(html.split(`<span class="check-sender">${photo.guest}</span>`), kind).toHaveLength(3);
    }
  });
});
