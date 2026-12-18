import { describe, expect, it } from "vitest";
import { qrSquares, qrSvg } from "../src/core/html";
import { SAMPLES, SAMPLE_KINDS, sampleScene, sampleScenes } from "../src/features/demo";
import { openingShow, sendToScreen } from "../src/features/demo/client/_big-screen";
import { chosenKind, qrDrawing } from "../src/features/demo/client/_sample-scene";
import { landingPage } from "../src/pages/landing";

const page = landingPage(false);

function section(name: string): string {
  const start = page.indexOf(`<section class="${name}"`);
  return page.slice(start, page.indexOf("</section>", start));
}

describe("sending a photo to the big screen", () => {
  const opening = openingShow(["a", "b", "c"], 12);

  it("opens with the last photo already up, so every other one changes something", () => {
    expect(opening).toEqual({ onScreen: "c", sent: ["c"], photoCount: 12 });
  });

  it("puts a new photo up, counts it and says whose it is", () => {
    const { show, news } = sendToScreen(opening, "a", "Priya");
    expect(show).toEqual({ onScreen: "a", sent: ["c", "a"], photoCount: 13 });
    expect(news).toBe("Priya’s photo is on the big screen. The event has 13 photos.");
  });

  it("shows a photo again without counting it twice", () => {
    const first = sendToScreen(opening, "a", "Priya").show;
    const { show, news } = sendToScreen(first, "c", "Priya");
    expect(show.onScreen).toBe("c");
    expect(show.photoCount).toBe(13);
    expect(news).toBe("Priya’s photo is back on the big screen.");
  });
});

describe("the kind of event the demos show", () => {
  it("comes from the page's address, and anything unknown is the wedding", () => {
    const scenes = sampleScenes();
    expect(chosenKind("?for=trip", scenes)).toBe("trip");
    expect(chosenKind("", scenes)).toBe("wedding");
    expect(chosenKind("?for=constructor", scenes)).toBe("wedding");
    expect(chosenKind("?for=%3Cb%3E", scenes)).toBe("wedding");
  });

  it("has its own name, colour and code, and four photos that fill a wide screen", () => {
    const scenes = sampleScenes();
    expect(Object.keys(scenes)).toEqual([...SAMPLE_KINDS]);
    for (const kind of SAMPLE_KINDS) {
      const scene = sampleScene(kind);
      expect(scene.name).toBe(SAMPLES[kind].name);
      expect(scene.toSend).toHaveLength(4);
      for (const id of scene.toSend) expect(SAMPLES[kind].photos.find((photo) => photo.id === id)?.portrait).toBe(false);
      expect(scene.photoCount + 3).toBe(SAMPLES[kind].photos.length);
    }
    expect(new Set(SAMPLE_KINDS.map((kind) => scenes[kind]?.qr)).size).toBe(4);
    expect(new Set(SAMPLE_KINDS.map((kind) => scenes[kind]?.fill)).size).toBe(4);
  });

  it("draws the same code from its squares as the page does", () => {
    const squares = qrSquares("http://localhost:8787/demo");
    const { viewBox, path } = qrDrawing(squares);
    const corners = (drawing: string) => [...drawing.matchAll(/M(\d+,\d+)/g)].map((match) => match[1]);
    const onPage = qrSvg("http://localhost:8787/demo");
    const drawn = corners(path);
    expect(onPage).toContain(`viewBox="${viewBox}"`);
    expect(drawn.length).toBeGreaterThan(200);
    expect(new Set(drawn)).toEqual(new Set(corners(onPage)));
  });
});

describe("the big screen before any script runs", () => {
  it("shows one of the phone's own photos, with the sender's name, and the phone can't be tapped", () => {
    const screen = section("screen-show");
    const scene = sampleScene("wedding");
    expect(screen).toContain(`<div class="slides"><img src="/e/demo/photos/${scene.toSend[3]}/display"`);
    expect(screen).toContain('<span class="slide-credit">Priya</span>');
    expect(screen).toContain('<div class="sender" inert>');
    expect(screen.match(/aria-label="Send photo \d of 4"/g)).toHaveLength(4);
    expect(screen.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("has a code that opens the sample event, not a page that doesn't exist", () => {
    const screen = section("screen-show");
    expect(screen).toContain(qrSvg("http://localhost:8787/demo"));
    expect(screen).not.toContain(qrSvg("http://localhost:8787/e/demo"));
  });

  it("loads the demo's script only when the section comes near", () => {
    expect(section("screen-show")).toMatch(/data-demo="\/assets\/big-screen\.[0-9a-f]{16}\.js"/);
    expect(page).not.toMatch(/<script[^>]*src="\/assets\/big-screen/);
  });
});
