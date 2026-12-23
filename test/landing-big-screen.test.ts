import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { qrSvg } from "../src/core/html";
import { SAMPLES, SAMPLE_KINDS, dealToScreen, parseSampleKind } from "../src/features/demo";
import { openingShow, sendToScreen } from "../src/features/demo/client/_big-screen";
import { landingPage } from "../src/pages/landing";
import { BIG_SCREEN_CSS } from "../src/pages/landing-big-screen-styles";
import { landingSample } from "../src/pages/landing-demo";

const page = landingPage(false);

function section(name: string): string {
  const start = page.indexOf(`<section class="${name} demo"`);
  expect(start).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</section>", start));
}

describe("sending a photo to the big screen", () => {
  const [a, b, c] = [{ src: "a", guest: "Jordan" }, { src: "b", guest: "John" }, { src: "c", guest: "Sam" }];
  const opening = openingShow([c, a, b], 12);

  it("opens with the first photo already up, so every other one changes something", () => {
    expect(opening).toEqual({ onScreen: c, sent: ["c"], photoCount: 12 });
  });

  it("puts a new photo up, counts it and says whose it is", () => {
    const { show, news } = sendToScreen(opening, b);
    expect(show).toEqual({ onScreen: b, sent: ["c", "b"], photoCount: 13 });
    expect(news).toBe("John’s photo is on the big screen. The event has 13 photos.");
  });

  it("shows a photo again without counting it twice", () => {
    const first = sendToScreen(opening, a).show;
    const { show, news } = sendToScreen(first, c);
    expect(show.onScreen).toBe(c);
    expect(show.photoCount).toBe(13);
    expect(news).toBe("Sam’s photo is back on the big screen.");
  });
});

describe("the kind of event the demos show", () => {
  it("comes from the page's address, and anything unknown is the wedding", () => {
    expect(parseSampleKind("trip")).toBe("trip");
    expect(parseSampleKind(undefined)).toBe("wedding");
    expect(parseSampleKind("constructor")).toBe("wedding");
    expect(parseSampleKind("<b>")).toBe("wedding");
  });

  it("has its own name and code, and four or six photos that fill a wide screen, each with its own guest", () => {
    const samples = SAMPLE_KINDS.map(landingSample);
    expect(samples.map((sample) => sample.kind)).toEqual([...SAMPLE_KINDS]);
    for (const sample of samples) {
      const { toSend, photoCount } = dealToScreen(sample);
      expect(sample.words.name).toBe(SAMPLES[sample.kind].name);
      expect(toSend).toHaveLength(sample.kind === "wedding" ? 6 : 4);
      expect(new Set(toSend.map(({ src }) => src)).size).toBe(toSend.length);
      for (const { src, guest } of toSend) expect(SAMPLES[sample.kind].photos.find((photo) => src.endsWith(photo.id))).toMatchObject({ shape: "wide", guest });
      expect(photoCount + toSend.length - 1).toBe(SAMPLES[sample.kind].photos.length);
    }
    expect(new Set(samples.map((sample) => sample.qr)).size).toBe(SAMPLE_KINDS.length);
  });

  it("changes to a code that opens the same sample as the one on the page", async () => {
    for (const kind of SAMPLE_KINDS) {
      const { qr, demo } = landingSample(kind);
      const served = await (await exports.default.fetch(`https://example.com${qr}`)).text();
      const onPage = qrSvg(`http://localhost:8787${demo}`);
      expect(served, kind).toBe(onPage);
      expect(landingPage(false, undefined, kind).split(onPage), kind).toHaveLength(6);
    }
  });
});

describe("the big screen before any script runs", () => {
  it("shows the phone's first photo, with its guest's name, and the phone can't be tapped", () => {
    const screen = section("screen-show");
    const { toSend } = dealToScreen(landingSample("wedding"));
    expect(screen).toContain(`<div class="slides"><img data-photo="screen.0/display" src="${toSend[0]!.src}/display"`);
    expect(screen).toContain('<span class="slide-credit">Jordan</span>');
    expect(screen).toContain('<div class="sender" inert>');
    expect(screen.match(/aria-label="Send photo \d"/g)).toHaveLength(6);
    expect(screen.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("has a code that opens the sample event, not a page that doesn't exist", () => {
    const screen = section("screen-show");
    expect(screen).toContain(qrSvg("http://localhost:8787/demo"));
    expect(screen).not.toContain(qrSvg("http://localhost:8787/e/demo"));
  });

  it("loads the demo's script only when the section comes near", () => {
    expect(section("screen-show")).toMatch(/data-nearby-script="\/assets\/big-screen\.[0-9a-f]{16}\.js"/);
    expect(page).not.toMatch(/<script[^>]*src="\/assets\/big-screen/);
  });

  it("clips the room in a way that focus can't scroll", () => {
    const rules = [...BIG_SCREEN_CSS.matchAll(/\.stage \{([^}]*)\}/g)].map((match) => match[1] ?? "").join(";");
    expect(rules.match(/overflow: [a-z]+/g)?.at(-1)).toBe("overflow: clip");
  });
});
