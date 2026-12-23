import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { KIND_PATHS, SAMPLE_KINDS } from "../src/features/demo";
import { HERO_LEAD, KIND_PAGES } from "../src/pages/landing-copy";
import { landingSample } from "../src/pages/landing-demo";

const ORIGIN = "https://example.com";

async function open(path: string): Promise<{ status: number; page: string }> {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual" });
  return { status: response.status, page: await response.text() };
}

function tag(page: string, pattern: RegExp): string {
  return pattern.exec(page)?.[1] ?? "";
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

describe("a page for each kind of event", () => {
  it("serves each kind at its own path with that kind chosen, its own title, description, canonical and lead", async () => {
    for (const kind of SAMPLE_KINDS) {
      const { title, description, lead } = KIND_PAGES[kind];
      const { status, page } = await open(KIND_PATHS[kind]);
      expect(status, kind).toBe(200);
      expect(tag(page, /<title>([^<]*)<\/title>/), kind).toBe(title);
      expect(tag(page, /<meta name="description" content="([^"]*)">/), kind).toBe(description);
      expect(page, kind).toContain(`<link rel="canonical" href="${ORIGIN}${KIND_PATHS[kind]}">`);
      expect(tag(page, /<meta property="og:title" content="([^"]*)">/), kind).toBe(title);
      expect(tag(page, /<meta property="og:description" content="([^"]*)">/), kind).toBe(description);
      expect(page, kind).toContain(`<body class="landing" data-kind="${kind}">`);
      expect(page, kind).toContain(`value="${kind}" autocomplete="off" checked`);
      expect(page, kind).toContain(`<p class="lead">${lead}</p>`);
      expect(page, kind).not.toContain(`<p class="lead">${HERO_LEAD}</p>`);
    }
  });

  it("describes each kind in 120 to 180 characters, saying small events are free and guests install nothing", () => {
    for (const kind of SAMPLE_KINDS) {
      const { description } = KIND_PAGES[kind];
      expect(description.length, kind).toBeGreaterThanOrEqual(120);
      expect(description.length, kind).toBeLessThanOrEqual(180);
      expect(description, kind).toContain("Free for small events");
      expect(description, kind).toContain("no app to install");
    }
  });

  it("gives each kind a different title, description and lead, no longer than the home page's", () => {
    for (const field of ["title", "description", "lead"] as const) {
      expect(new Set(SAMPLE_KINDS.map((kind) => KIND_PAGES[kind][field])).size, field).toBe(SAMPLE_KINDS.length);
    }
    for (const kind of SAMPLE_KINDS) expect(wordCount(KIND_PAGES[kind].lead), kind).toBeLessThanOrEqual(wordCount(HERO_LEAD));
  });

  it("starts each kind's lead with what the host makes, and says guests install nothing", () => {
    for (const lead of [HERO_LEAD, ...SAMPLE_KINDS.map((kind) => KIND_PAGES[kind].lead)]) {
      expect(lead).toMatch(/^Make a page for /);
      expect(lead).toContain("no app to install");
    }
  });

  it("gives the browser each kind's lead for a switch in place, and the home page's for the wedding, whose tab goes home", () => {
    expect(landingSample("wedding").lead).toBe(HERO_LEAD);
    for (const kind of SAMPLE_KINDS.filter((other) => other !== "wedding")) expect(landingSample(kind).lead, kind).toBe(KIND_PAGES[kind].lead);
  });

  it("keeps the home page's own title, canonical and lead on the wedding sample", async () => {
    const { status, page } = await open("/");
    expect(status).toBe(200);
    expect(page).toContain("<title>everyone.camera: one link for everyone’s photos</title>");
    expect(page).toContain(`<link rel="canonical" href="${ORIGIN}/">`);
    expect(page).toContain(`<p class="lead">${HERO_LEAD}</p>`);
    expect(page).toContain('<body class="landing" data-kind="wedding">');
  });

  it("moves an old link to a kind for good, keeping anything else in the address", async () => {
    for (const kind of SAMPLE_KINDS) {
      const response = await exports.default.fetch(`${ORIGIN}/?for=${kind}`, { redirect: "manual" });
      expect(response.status, kind).toBe(301);
      expect(response.headers.get("location"), kind).toBe(`${ORIGIN}${KIND_PATHS[kind]}`);
    }
    const shared = await exports.default.fetch(`${ORIGIN}/?ref=a&for=trip#pricing`, { redirect: "manual" });
    expect(shared.headers.get("location")).toBe(`${ORIGIN}/trips?ref=a`);
  });
});
