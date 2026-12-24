import { LANDING_HERO_CSS } from "../src/pages/landing-hero-styles";
import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { KIND_PATHS, SAMPLES, SAMPLE_KINDS, dealPhotos, type LandingSamples } from "../src/features/demo";
import { addressFor, isKindPage, sampleFor } from "../src/features/demo/client/_landing-kind";
import { LONGEST_SPELLING } from "../src/features/demo/client/_spell";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

function samplesOn(page: string): LandingSamples {
  const escaped = /<template id="landing-samples">(.*?)<\/template>/s.exec(page)![1]!;
  return JSON.parse(escaped.replaceAll("&quot;", '"').replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))));
}

function switcherOn(page: string): string {
  return page.slice(page.indexOf('class="hero-tabs"'), page.indexOf('class="table"'));
}

describe("landing hero tabs", () => {
  it("shows no scrollbar under the kinds in older Chrome", () => {
    expect(LANDING_HERO_CSS).toContain(".hero-kinds::-webkit-scrollbar { display: none; }");
  });

  it("offers Wedding first and selected, then the six other kinds, with a field to type another, hidden until script runs", () => {
    const page = landingPage(false);
    const tabs = switcherOn(page);
    expect(page).toContain('<div class="hero-kinds" data-needs-script hidden>\n<div class="hero-tabs" role="radiogroup" aria-label="Kind of event">');
    expect(tabs).toContain(`type="text" maxlength="${LONGEST_SPELLING}" placeholder="or type yours" aria-label="Type your own event"`);
    expect([...tabs.matchAll(/<span>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(["Wedding", "Birthday", "Race", "Conference", "Trip", "Work", "Street party"]);
    expect(tabs.match(/ checked/g)).toHaveLength(1);
    expect(tabs).toContain('value="wedding" autocomplete="off" checked');
    const samples = samplesOn(page);
    expect(samples.wedding.name).toBe("Maya & Theo’s wedding");
    expect(samples.trip.name).toBe("Lisbon trip");
    expect(samples.birthday.name).toBe("Sam turns 30");
    expect(samples.work.name).toBe("Office party");
    expect(page).toContain('<b class="table-name">Maya &#38; Theo’s wedding</b>');
  });

  it("opens on the kind in the address, and on the wedding for any other value", async () => {
    const open = async (address: string) => (await exports.default.fetch(`https://example.com${address}`)).text();
    for (const kind of SAMPLE_KINDS) {
      const page = await open(KIND_PATHS[kind]);
      const { name, gap, photos } = samplesOn(page)[kind];
      expect(page).toContain(`<body class="landing" data-kind="${kind}">`);
      expect(switcherOn(page)).toContain(`value="${kind}" autocomplete="off" checked`);
      expect(page).toContain(`<b class="table-name">${name.replace("&", "&#38;")}</b>`);
      expect(page).toContain(`class="loose" data-src="${photos[0]!.src}"`);
      expect(page).toContain(`>${gap}</p>`);
      expect(page).toContain(`<a class="cta ghost" href="/demo${kind === "wedding" ? "" : `?kind=${kind}`}">Try the sample</a>`);
    }
    expect(await open("/?for=funeral")).toContain('<body class="landing" data-kind="wedding">');
  });

  it("draws every kind's demos with no coloured line, like the events hosts make", async () => {
    expect(LANDING_CSS).not.toContain("--wrapper-cobalt");
    for (const kind of SAMPLE_KINDS) {
      const page = await (await exports.default.fetch(`https://example.com${KIND_PATHS[kind]}`)).text();
      expect(page, kind).not.toContain("--wrapper-cobalt");
    }
  });

  it("serves a code for each kind that the scan tile can change to", async () => {
    const samples = samplesOn(landingPage(false));
    const codes = await Promise.all(SAMPLE_KINDS.map(async (kind) => {
      const response = await exports.default.fetch(`https://example.com${samples[kind].qr}`);
      expect(response.headers.get("content-type"), kind).toBe("image/svg+xml");
      return response.text();
    }));
    expect(new Set(codes).size).toBe(SAMPLE_KINDS.length);
  });
});

describe("the chosen kind", () => {
  it("falls back to the wedding", () => {
    const samples = samplesOn(landingPage(false));
    expect(sampleFor(samples, "trip").name).toBe("Lisbon trip");
    for (const unknown of [undefined, "", "funeral", "toString"]) expect(sampleFor(samples, unknown).kind).toBe("wedding");
  });

  it("is kept in the address beside anything already there, and the wedding needs nothing", () => {
    expect(addressFor("https://example.com/?ref=a#pricing", "trip")).toBe("https://example.com/trips?ref=a#pricing");
    expect(addressFor("https://example.com/trips", "work")).toBe("https://example.com/work-events");
    expect(addressFor("https://example.com/trips", "wedding")).toBe("https://example.com/");
    expect(addressFor("https://example.com/?for=trip", "street")).toBe("https://example.com/street-parties");
  });

  it("tours the kinds only on the home page, never on a kind's own page", () => {
    expect(isKindPage("/")).toBe(false);
    for (const kind of SAMPLE_KINDS) expect(isKindPage(KIND_PATHS[kind]), kind).toBe(true);
    expect(isKindPage("/pricing")).toBe(false);
  });

  it("leaves three photos to send and puts the rest in the event", () => {
    expect(dealPhotos([1, 2, 3, 4, 5])).toEqual({ toSend: [1, 2, 3], shown: [4, 5] });
    for (const kind of SAMPLE_KINDS) expect(dealPhotos(SAMPLES[kind].photos).shown.length, kind).toBeGreaterThanOrEqual(5);
  });
});
