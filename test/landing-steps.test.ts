import { describe, expect, it } from "vitest";
import { LANDING_SPOTS, SAMPLES, SAMPLE_KINDS } from "../src/features/demo";
import { parseStage, sentNews } from "../src/features/demo/client/_steps-demo";
import { landingPage } from "../src/pages/landing";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";

function howSection(kind: (typeof SAMPLE_KINDS)[number] = "wedding"): string {
  const page = landingPage(false, undefined, kind);
  const start = page.indexOf('<section class="how demo"');
  return page.slice(start, page.indexOf("</section>", start));
}

describe("the landing page's steps", () => {
  it("walks a visitor from the code to their photo, one button at a time", () => {
    const stages = [...howSection().matchAll(/data-stage="(\w+)"/g)].map((match) => match[1]);
    expect(stages).toEqual(["scan", "name", "page", "pick", "sent"]);
    const goesTo = [...howSection().matchAll(/data-to="(\w+)"/g)].map((match) => match[1]);
    expect(goesTo).toEqual(["name", "page", "pick", "pick"]);
    for (const stage of stages) expect(LANDING_DEMO_CSS).toContain(`[data-at="${stage}"] [data-stage="${stage}"]`);
    expect(["scan", "sent", "nowhere", undefined].map(parseStage)).toEqual(["scan", "sent", "scan", "scan"]);
  });

  it("shows the camera on the code before any script runs, with nothing to tap", () => {
    expect(howSection()).toContain('data-at="scan"');
    expect(howSection()).toContain('<div class="steps-phone" inert>');
    expect(howSection()).toMatch(/data-nearby-script="\/assets\/steps-demo\.[0-9a-f]{16}\.js"/);
  });

  it("shares no class with the hero, whose layout it would change", () => {
    const page = landingPage(false);
    const classesIn = (html: string) => new Set([...html.matchAll(/ class="([^"]+)"/g)].flatMap((match) => match[1]!.split(" ")));
    const hero = classesIn(page.slice(page.indexOf('<header class="band"'), page.indexOf("<main")));
    expect(hero).toContain("hand");
    expect([...classesIn(howSection())].filter((name) => hero.has(name))).toEqual([]);
  });

  it("offers photos that aren't on the wall yet, so the count stays true", () => {
    for (const kind of SAMPLE_KINDS) {
      const { library, wall } = LANDING_SPOTS[kind];
      expect(library.filter((place) => wall.includes(place)), kind).toEqual([]);
      expect(new Set([...library, ...wall]).size, kind).toBe(library.length + wall.length);
      expect(Math.max(...library, ...wall), kind).toBeLessThan(SAMPLES[kind].photos.length);
      expect(howSection(kind).match(/<button type="button" data-place="library\.\d" aria-label="Send photo \d">/g), kind).toHaveLength(library.length);
    }
    expect(sentNews(10)).toBe("Your photo is in. The event has 10 photos.");
  });

  it("names no guest who isn't in the chosen kind of event", () => {
    for (const kind of SAMPLE_KINDS) {
      const typed = /data-say="visitor">([^<]+)</.exec(howSection(kind))?.[1];
      expect(SAMPLES[kind].photos.map((photo) => photo.guest), kind).toContain(typed);
    }
  });
});
