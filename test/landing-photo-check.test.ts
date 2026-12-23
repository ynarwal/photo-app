import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS } from "../src/features/demo";
import { OPENING, decide, sendPhoto, sendStatue } from "../src/features/demo/client/_photo-check-demo";
import { landingPage } from "../src/pages/landing";
import { landingSample } from "../src/pages/landing-demo";
import { LANDING_CSS } from "../src/pages/landing-styles";

function section(page: string): string {
  const start = page.indexOf('<section class="photo-check demo"');
  expect(start).toBeGreaterThan(page.indexOf('<section class="access demo"'));
  return page.slice(start, page.indexOf("</section>", start));
}

const { check: WAITING } = sendStatue("John");

describe("the landing page's demo of the AI photo check", () => {
  it("puts the statue on the big screen only once the host approves it", () => {
    expect(OPENING).toEqual({ statue: "none", onScreen: "photo" });
    expect(decide(WAITING, "approved")).toEqual({ check: { statue: "approved", onScreen: "statue" }, news: "Approved. The statue is on the big screen." });
    expect(decide(WAITING, "deleted")).toEqual({ check: { statue: "deleted", onScreen: "photo" }, news: "Deleted. The room won’t see the statue." });
  });

  it("makes the statue wait again each time it is sent, even when it was on the screen", () => {
    const { check, news } = sendStatue("John");
    expect(check).toEqual(WAITING);
    expect(news).toBe("John’s photo of a statue may show nudity, so it waits for you. Approve it or delete it.");
  });

  it("shows an ordinary photo straight away and leaves the statue where it was", () => {
    const { check } = decide(WAITING, "approved");
    expect(sendPhoto(check, "John")).toEqual({ check: { statue: "approved", onScreen: "photo" }, news: "John’s photo is on the big screen." });
    expect(sendPhoto(WAITING, "John").check.statue).toBe("waiting");
    expect(sendPhoto(OPENING, "John").check.statue).toBe("none");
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

  it("says there is nothing to review until the statue is sent, once the script runs", () => {
    const html = section(landingPage(false));
    expect(html).toContain('<p class="check-title check-none">Nothing to review</p><p class="check-title check-decided">All done</p>');
    expect(LANDING_CSS).toContain('.landing [data-statue="none"] .check-decided, .landing .photo-check:not([data-statue="none"]) .check-none { display: none; }');
  });

  it("says that AI can be wrong and never that it blocks or catches everything", () => {
    const html = section(landingPage(false));
    expect(html).toContain("It can make mistakes");
    expect(html).not.toMatch(/block|catch|every|always|never/i);
  });

  it("uses a photo and a guest from the chosen kind of event", () => {
    for (const kind of SAMPLE_KINDS) {
      const photo = landingSample(kind).photos[0]!;
      const html = section(landingPage(false, undefined, kind));
      expect(html, kind).toContain(`<img src="${photo.src}/display"`);
      expect(html.split(`<span class="check-sender">${photo.guest}</span>`), kind).toHaveLength(3);
    }
  });
});
