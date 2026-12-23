import { describe, expect, it } from "vitest";
import { SAMPLES, SAMPLE_KINDS } from "../src/features/demo";
import { dragged, heardSoFar } from "../src/features/demo/client/_guestbook-demo";
import { lensOver, nudged, placeOf, pointAt, type Point } from "../src/features/demo/client/_magnifier";
import { landingPage } from "../src/pages/landing";
import { landingSample } from "../src/pages/landing-demo";

function section(name: string, kind: (typeof SAMPLE_KINDS)[number] = "wedding"): string {
  const page = landingPage(false, undefined, kind);
  const start = page.indexOf(`<section class="${name} demo"`);
  return page.slice(start, page.indexOf("</section>", start));
}

const DESK = { left: 100, top: 50, right: 500, bottom: 550 };
const CARD = { left: 120, top: 90, right: 320, bottom: 170 };

describe("dragging a guestbook note", () => {
  it("follows the pointer from where the note already was", () => {
    expect(dragged({ x: 5, y: 10 }, { x: 30, y: -20 }, CARD, DESK)).toEqual({ x: 35, y: -10 });
  });

  it("stops at every edge of the desk", () => {
    expect(dragged({ x: 0, y: 0 }, { x: -900, y: -900 }, CARD, DESK)).toEqual({ x: -20, y: -40 });
    expect(dragged({ x: 0, y: 0 }, { x: 900, y: 900 }, CARD, DESK)).toEqual({ x: 180, y: 380 });
    expect(dragged({ x: 7, y: 7 }, { x: 900, y: 900 }, CARD, DESK)).toEqual({ x: 187, y: 387 });
  });
});

describe("the landing page's guestbook", () => {
  it("moves along the voice message second by second", () => {
    expect(heardSoFar(0, 24)).toEqual({ time: "0:00", share: 0, spoken: "0 of 24 seconds" });
    expect(heardSoFar(12, 24)).toEqual({ time: "0:12", share: 0.5, spoken: "12 of 24 seconds" });
  });

  it("offers no play button, since there is no sound, and keeps its controls hidden until scripts run", () => {
    const html = section("guestbook");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('<form class="pen" data-needs-script hidden>');
    expect(html).toMatch(/<input type="range" aria-label="Move along the voice message" min="0" max="24" value="9"[^>]* data-needs-script hidden>/);
  });

  it("never sends the visitor's own note anywhere", () => {
    const [field = ""] = /<input id="your-note"[^>]*>/.exec(section("guestbook")) ?? [];
    expect(field).toContain('maxlength="60"');
    expect(field).not.toContain("name=");
    expect(section("guestbook")).not.toMatch(/<form[^>]*(action|method)=/);
  });

  it("shows both notes and the voice message of each kind of event", () => {
    for (const kind of SAMPLE_KINDS) {
      const { voice, notes } = SAMPLES[kind].guestbook;
      const text = section("guestbook", kind).replace(/&#39;/g, "'");
      for (const words of [voice, ...notes.flatMap(({ guest, body }) => [guest, body])]) expect(text, kind).toContain(words);
    }
  });
});

const PHOTO = { width: 800, height: 600 };
const LENS = { lens: 168, zoom: 5 };

describe("the magnifying glass", () => {
  it("opens over the detail, whatever the shape of the frame", () => {
    const eye: Point = [0.39, 0.44];
    for (const frame of [{ width: 800, height: 600 }, { width: 300, height: 400 }, { width: 700, height: 200 }]) {
      const at = placeOf(eye, frame, PHOTO);
      const { width, height, photoLeft, photoTop } = lensOver(at, { frame, photo: PHOTO, focus: eye, ...LENS });
      expect((LENS.lens / 2 - photoLeft) / width).toBeCloseTo(eye[0]);
      expect((LENS.lens / 2 - photoTop) / height).toBeCloseTo(eye[1]);
    }
  });

  it("keeps every kind's detail inside a square frame and a tall one", () => {
    for (const kind of SAMPLE_KINDS) {
      const { at } = landingSample(kind).closeUp;
      for (const frame of [{ width: 300, height: 300 }, { width: 420, height: 470 }]) {
        for (const share of placeOf(at, frame, PHOTO)) {
          expect(share, kind).toBeGreaterThan(0.05);
          expect(share, kind).toBeLessThan(0.95);
        }
      }
    }
  });

  it("shows the photo five times bigger, centred on the pointer", () => {
    const frame = { width: 400, height: 300 };
    expect(lensOver([0.5, 0.5], { frame, photo: PHOTO, focus: [0.5, 0.5], ...LENS })).toEqual({ left: 116, top: 66, width: 2000, height: 1500, photoLeft: 84 - 1000, photoTop: 84 - 750 });
  });

  it("follows the pointer and the arrow keys, and stays over the photo", () => {
    expect(pointAt(100, 75, { width: 400, height: 300 })).toEqual([0.25, 0.25]);
    expect(pointAt(-5, 900, { width: 400, height: 300 })).toEqual([0, 1]);
    expect(nudged([0.5, 0.5], "ArrowRight")).toEqual([0.53, 0.5]);
    expect(nudged([0.5, 0.5], "ArrowUp")).toEqual([0.5, 0.46]);
    expect(nudged([0, 1], "ArrowLeft")).toEqual([0, 1]);
    expect(nudged([0, 1], "ArrowDown")).toEqual([0, 1]);
    expect(nudged([0.5, 0.5], "Tab")).toBeNull();
  });

  it("describes the photo and hides the glass until scripts run", () => {
    for (const kind of SAMPLE_KINDS) {
      const html = section("originals", kind);
      expect(html, kind).toContain(`alt="${landingSample(kind).closeUp.alt.replace(/'/g, "&#39;")}"`);
      expect(html, kind).toContain('<span class="lens" data-needs-script hidden>');
      expect(html, kind).not.toContain("tabindex");
    }
  });
});
