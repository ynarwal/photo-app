import { describe, expect, it } from "vitest";
import { guestView, revealNews, type Party } from "../src/features/demo/client/_reveal-demo";
import { RevealBand } from "../src/features/reveal/views";
import { isRevealed } from "../src/core/reveal";
import { landingPage } from "../src/pages/landing";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";

const DAY = new Date(2026, 5, 20);
const NINE_PM = 21 * 60;
const PARTY: Party = { revealAt: NINE_PM, ownPhotos: 3, othersAddedAt: [16 * 60, 18 * 60, 20 * 60] };

const viewAt = (minutes: number) => guestView(minutes, PARTY, DAY);

function revealSection(): string {
  const page = landingPage(false);
  const start = page.indexOf('<section class="reveal demo"');
  return page.slice(start, page.indexOf("</section>", start));
}

describe("what a guest sees around the reveal", () => {
  it("shows only their own photos until the hour, and everyone's from the hour on", () => {
    expect(viewAt(NINE_PM - 1)).toMatchObject({ isRevealed: false, count: 3 });
    expect(viewAt(NINE_PM)).toMatchObject({ isRevealed: true, count: 6 });
    expect(viewAt(NINE_PM - 15)).toMatchObject({ isRevealed: false, count: 3 });
  });

  it("changes at the same moment as the app's own rule", () => {
    const at = new Date(2026, 5, 20, 21).getTime();
    for (const minutes of [NINE_PM - 1, NINE_PM, NINE_PM + 1]) {
      const now = new Date(2026, 5, 20, 0, minutes).getTime();
      expect(viewAt(minutes).isRevealed, String(minutes)).toBe(isRevealed({ mode: "at", at }, now));
    }
  });

  it("counts other guests' photos as they come in, without showing them", () => {
    expect(viewAt(15 * 60).detail).toBe("You’ll see your own here until then.");
    expect(viewAt(16 * 60).detail).toBe("You’ll see your own here until then. 1 photo from other guests so far.");
    expect(viewAt(20 * 60).detail).toBe("You’ll see your own here until then. 3 photos from other guests so far.");
  });

  it("says when the photos appear in the words the event page uses", async () => {
    expect(viewAt(15 * 60).lead).toMatch(/^Everyone’s photos appear today at 9:00\sPM\.$/i);
    expect(viewAt(19 * 60).lead).toBe("Everyone’s photos appear in 2 hours.");
    const band = String(await RevealBand({ reveal: { mode: "at", at: Date.now() }, isHost: false, viewOnly: false, othersCount: 3 }));
    expect(band).toContain("Everyone’s photos appear ");
    expect(band).toContain(viewAt(20 * 60).detail);
  });

  it("runs the clock past midnight into the next morning", () => {
    expect(viewAt(16 * 60).partOfDay).toBe("In the afternoon");
    expect(viewAt(17 * 60).partOfDay).toBe("In the evening");
    expect(viewAt(24 * 60)).toMatchObject({ partOfDay: "After midnight", isRevealed: true });
    expect(viewAt(33 * 60).partOfDay).toBe("The next morning");
    expect(viewAt(33 * 60).clock).toMatch(/^9:00\sAM$/i);
  });

  it("tells screen readers when the photos appear and when they hide again", () => {
    expect(revealNews(viewAt(NINE_PM))).toMatch(/^9:00\sPM\. The guest now sees everyone’s photos, 6 in all\.$/i);
    expect(revealNews(viewAt(20 * 60))).toMatch(/^8:00\sPM\. The guest sees only their own 3 photos again\.$/i);
  });
});

describe("landing demo of the surprise reveal", () => {
  it("is marked Paid and starts before the hour, with the other photos hidden", () => {
    const section = revealSection();
    expect(section).toContain('<p class="lede"><span class="paid-tag">Paid</span>Pick when guests see each other’s photos.');
    const range = /min="(\d+)" max="(\d+)" step="15" value="(\d+)"/.exec(section)?.slice(1).map(Number) ?? [];
    expect(range).toEqual([15 * 60, 33 * 60, 18 * 60]);
    expect(section).toContain(`data-reveal-at="${NINE_PM}"`);
    expect(section).not.toContain("data-revealed");
    expect(LANDING_DEMO_CSS).toContain(".landing .guest-phone [data-added-at] { opacity: 0;");
    const addedAt = [...section.matchAll(/data-added-at="(\d+)"/g)].map((match) => Number(match[1]));
    expect(addedAt).toHaveLength(9);
    for (const minutes of addedAt) expect(minutes).toBeLessThan(NINE_PM);
  });

  it("puts the clock before the phone, so on a phone both are in view, and beside it from 900px", () => {
    const section = revealSection();
    expect(section.indexOf('class="clock"')).toBeGreaterThan(0);
    expect(section.indexOf('class="clock"')).toBeLessThan(section.indexOf('class="guest-phone"'));
    expect(LANDING_DEMO_CSS).toMatch(/\.landing \.guest-phone \{ [^}]*grid-area: 1 \/ 1 \/ 5 \/ 2; \}/);
    expect(LANDING_DEMO_CSS).toContain(".landing .reveal .clock { grid-area: 2 / 2;");
  });

  it("gives the clock a name and a spoken time, and hides it where scripts are off", () => {
    const section = revealSection();
    expect(section).toContain('<div class="clock" data-needs-script hidden');
    expect(section).toContain('<label class="clock-label" for="reveal-clock">Drag the clock</label>');
    expect(section).toContain('aria-valuetext="6:00 pm, in the evening"');
    expect(section).toContain("<noscript><p class=\"clock\">Until 9 pm, the hour you picked, this guest sees only their own photos. Then everyone’s appear together.</p></noscript>");
  });

  it("makes the whole 44px height of the slider draggable, with a nudge only when motion is allowed", () => {
    expect(LANDING_DEMO_CSS).toMatch(/\.landing input\.slider \{[^}]*height: 44px;/);
    expect(LANDING_DEMO_CSS).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\n  \.landing \.shown input\.slider::-webkit-slider-thumb \{ animation: slider-nudge/);
  });
});
