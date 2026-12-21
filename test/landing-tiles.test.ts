import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

const page = landingPage(false);

function answers(): string {
  const faq = page.slice(page.indexOf('class="faq"'), page.indexOf('class="closing"'));
  return [...faq.matchAll(/<summary>[^<]+<\/summary><p>([^<]+)<\/p>/g)].map((match) => match[1]!).join("\n");
}

describe("what the landing tiles and the group chat list used to say", () => {
  it("is in the questions, every point of it", () => {
    const said = answers();
    const points = [
      "Photos wait on the guest’s phone and try again when the signal comes back, so nothing is lost.",
      "Yes, when the host turns it on. Each guest takes a selfie, and their own phone finds the photos they’re in.",
      "Take every photo in one zip, or just the ones you like.",
      "turn on approval and nothing appears until you’ve seen it.",
      "you can add a password, or make it invite-only so each guest gets their own link by email.",
      "add challenges like “the first dance”, whose photos land in their own album.",
      "Copy a ready-made invite, a day-of reminder and a last call for the MC",
      "Try it in the sample event, where nothing you do is saved.",
      "Group chats usually shrink photos when they send them; here, a download is the file the guest added.",
      "Guests don’t join a group or share their phone number, and every photo is in one grid.",
    ];
    for (const point of points) expect(said).toContain(point);
    expect(page).not.toContain("tile-grid");
    const headings = [...page.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]!).filter((heading) => heading !== "Sign in" && heading !== "Check your email");
    expect(headings).toHaveLength(11);
    for (const heading of headings) expect(heading).toContain("\n");
  });

  it("still opens the sample event from below the demos", () => {
    const closing = page.slice(page.indexOf('class="closing"'), page.indexOf("</main>"));
    expect(closing).toContain('<a class="cta ghost" href="/demo">Try the sample</a>');
  });

  it("has a Create an event link in the hero and one in the closing section, outside the hidden sticky bar", () => {
    const withoutBar = page.replace(/<div class="sticky-bar" hidden>.*?<\/div>/, "");
    expect(withoutBar.match(/>Create an event(?:<\/span>)?(?:<svg.*?<\/svg>)?<\/a>/g)).toHaveLength(2);
  });
});
