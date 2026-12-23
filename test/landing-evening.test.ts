import { describe, expect, it } from "vitest";
import { skyAt } from "../src/features/demo/evening-sky";
import { guestView, type Party } from "../src/features/demo/client/_reveal-demo";
import { landingPage } from "../src/pages/landing";

const HOUR = 60;
const DAY = new Date(2026, 5, 20);
const PARTY: Party = { revealAt: 21 * HOUR, ownPhotos: 3, othersAddedAt: [16 * HOUR, 18 * HOUR, 20 * HOUR] };

const pileAt = (hour: number) => {
  const { faceDown, pile } = guestView(hour * HOUR, PARTY, DAY);
  return { faceDown, pile };
};

function revealSection(kind: "wedding" | "trip" = "wedding"): string {
  const page = landingPage(false, undefined, kind);
  const start = page.indexOf('<section class="reveal demo"');
  return page.slice(start, page.indexOf("</section>", start));
}

describe("the sky behind the reveal", () => {
  it("goes from day to a golden evening to night and back to day", () => {
    expect(skyAt(15 * HOUR)).toMatchObject({ gold: 0, dark: 0, lit: 0 });
    expect(skyAt(18.5 * HOUR)).toMatchObject({ gold: 1, dark: 0, lit: 0 });
    expect(skyAt(21 * HOUR)).toMatchObject({ dark: 1, lit: 1 });
    expect(skyAt(24 * HOUR)).toMatchObject({ dark: 1, lit: 1 });
    expect(skyAt(33 * HOUR)).toMatchObject({ gold: 0, dark: 0, lit: 0 });
  });

  it("changes little by little, never in a jump", () => {
    for (let minutes = 15 * HOUR; minutes < 33 * HOUR; minutes += 15) {
      const [now, next] = [skyAt(minutes), skyAt(minutes + 15)];
      for (const part of ["gold", "dark", "lit"] as const) {
        expect(now[part], String(minutes)).toBeGreaterThanOrEqual(0);
        expect(now[part], String(minutes)).toBeLessThanOrEqual(1);
        expect(Math.abs(next[part] - now[part]), String(minutes)).toBeLessThanOrEqual(0.27);
      }
    }
  });

  it("has the sun up by day and the moon up by night, never both high", () => {
    expect(skyAt(16 * HOUR).sun.y).toBeLessThan(50);
    expect(skyAt(16 * HOUR).moon.y).toBeGreaterThan(100);
    expect(skyAt(19.25 * HOUR).moon.y).toBeGreaterThan(100);
    expect(skyAt(24 * HOUR).sun.y).toBeGreaterThan(100);
    expect(skyAt(24 * HOUR).moon.y).toBeLessThan(50);
    expect(skyAt(32 * HOUR).sun.y).toBeLessThan(60);
    expect(skyAt(32 * HOUR).moon.y).toBeGreaterThan(100);
  });
});

describe("the pile beside the guest's phone", () => {
  it("grows face down until the hour, then is out", () => {
    expect(pileAt(15)).toEqual({ faceDown: 0, pile: "Nobody else has added one yet" });
    expect(pileAt(16)).toMatchObject({ faceDown: 1, pile: expect.stringMatching(/^1 face down until 9:00\sPM$/i) });
    expect(pileAt(20.75)).toMatchObject({ faceDown: 3, pile: expect.stringMatching(/^3 face down until 9:00\sPM$/i) });
    expect(pileAt(21)).toEqual({ faceDown: 0, pile: "Everyone’s photos are out" });
  });

  it("starts with the photos added by the clock's first hour, and is never inside the phone", () => {
    const html = revealSection();
    const pile = html.slice(html.indexOf('<div class="pile"'), html.indexOf('<figure class="guest-phone"'));
    expect(pile.match(/class="photo-back in"/g)).toHaveLength(4);
    expect(pile.match(/class="photo-back"/g)).toHaveLength(5);
    expect(pile).toContain("<p>4 face down until 9:00 pm</p>");
    expect(html.slice(html.indexOf('<figure class="guest-phone"'))).not.toContain("photo-back");
  });

  it("holds no more photos than the kind of event has from other guests", () => {
    expect(revealSection("wedding")).toContain('style="--prints: 9"');
    expect(revealSection("trip")).toContain('style="--prints: 5"');
  });
});
