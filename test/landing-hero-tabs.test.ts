import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { WRAPPERS } from "../src/core/layout";
import { SAMPLES, SAMPLE_KINDS, dealPhotos, type LandingSamples } from "../src/features/demo";
import { addressFor, sampleFor } from "../src/features/demo/client/_landing-kind";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

function samplesOn(page: string): LandingSamples {
  const escaped = /<template id="landing-samples">(.*?)<\/template>/s.exec(page)![1]!;
  return JSON.parse(escaped.replaceAll("&quot;", '"').replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))));
}

function switcherOn(page: string): string {
  return page.slice(page.indexOf('class="hero-tabs"'), page.indexOf('class="pair"'));
}

describe("landing hero tabs", () => {
  it("offers Wedding first and selected, then Birthday, Trip and Work do, hidden until script runs", () => {
    const page = landingPage(false);
    const tabs = switcherOn(page);
    expect(tabs).toContain('role="radiogroup" aria-label="Kind of event" hidden');
    expect([...tabs.matchAll(/<span>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(["Wedding", "Birthday", "Trip", "Work do"]);
    expect(tabs.match(/ checked/g)).toHaveLength(1);
    expect(tabs).toContain('value="wedding" autocomplete="off" checked');
    const samples = samplesOn(page);
    expect(samples.wedding.name).toBe("Maya & Theo’s wedding");
    expect(samples.trip.name).toBe("Lisbon trip");
    expect(samples.birthday.name).toBe("Sam turns 30");
    expect(samples.work.name).toBe("Third floor away day");
    expect(page).toContain("<h1>Maya &#38; Theo’s wedding</h1>");
  });

  it("opens on the kind in the address, and on the wedding for any other value", async () => {
    const open = async (query: string) => (await exports.default.fetch(`https://example.com/${query}`)).text();
    for (const kind of SAMPLE_KINDS) {
      const page = await open(`?for=${kind}`);
      const { name, challenges, photos } = samplesOn(page)[kind];
      expect(page).toContain(`<body class="landing" data-kind="${kind}">`);
      expect(switcherOn(page)).toContain(`value="${kind}" autocomplete="off" checked`);
      expect(page).toContain(`<h1>${name.replace("&", "&#38;")}</h1>`);
      expect(page).toContain(`aria-label="${photos[0]!.guest}’s phone"`);
      expect(page.split(`<b>${challenges[0]}</b>`)).toHaveLength(3);
      expect(page).toContain(`<a class="cta ghost" href="/demo${kind === "wedding" ? "" : `?kind=${kind}`}">Try a sample event</a>`);
    }
    expect(await open("?for=funeral")).toContain('<body class="landing" data-kind="wedding">');
  });

  it("gives each kind its own band colour", () => {
    for (const kind of SAMPLE_KINDS.filter((other) => other !== "wedding")) {
      const { fill, deep } = WRAPPERS[SAMPLES[kind].wrapper];
      expect(LANDING_CSS).toContain(`.landing[data-kind="${kind}"] { --wrapper-cobalt: ${fill}; --wrapper-cobalt-deep: ${deep}; }`);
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
    expect(addressFor("https://example.com/?ref=a#pricing", "trip")).toBe("https://example.com/?ref=a&for=trip#pricing");
    expect(addressFor("https://example.com/?for=trip", "work")).toBe("https://example.com/?for=work");
    expect(addressFor("https://example.com/?for=trip", "wedding")).toBe("https://example.com/");
  });

  it("leaves three photos to send and puts the rest in the event", () => {
    expect(dealPhotos([1, 2, 3, 4, 5])).toEqual({ toSend: [1, 2, 3], shown: [4, 5] });
    for (const kind of SAMPLE_KINDS) expect(dealPhotos(SAMPLES[kind].photos).shown.length, kind).toBeGreaterThanOrEqual(5);
  });
});
