import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { confettiStyles } from "../src/client/_confetti";
import { draftText, parseDraft, unpaidDraft } from "../src/features/gift/client/_gift-draft";
import { letterIntro, tidyName } from "../src/features/gift/gift-words";
import { KIND_PATHS, SAMPLE_KINDS } from "../src/features/demo";
import { guestRange, PAID_TIERS } from "../src/features/plans";
import { KIND_PAGES } from "../src/pages/landing-copy";
import { PRESENT_CSS } from "../src/pages/present-styles";

const ORIGIN = "https://example.com";

async function presentAt(path: string, form?: Record<string, string>): Promise<string> {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, form ? { method: "POST", body: new URLSearchParams(form) } : {});
  const page = await response.text();
  const start = page.indexOf('<div class="present">');
  return page.slice(start, page.indexOf("</button>", start));
}

const text = (markup: string) => markup.replace(/<[^>]*>/g, "");

describe("the present", () => {
  it("keeps its letter outside the button and out of aria-hidden, so a screen reader reads it wrapped or open", async () => {
    for (const path of ["/", "/gift", "/gift?sent"]) {
      const present = await presentAt(path);
      const letter = /<div class="letter">([^]*?)<\/div>/.exec(present)?.[1] ?? "";
      expect(text(letter), path).toContain("photo event");
      expect(letter, path).not.toContain("aria-hidden");
      expect(present.indexOf('<div class="letter">'), path).toBeLessThan(present.indexOf("<button"));
      expect(present, path).toContain('<button type="button" class="wrapping" data-needs-script hidden aria-label="Open the present">');
    }
  });

  it("stands open until a script takes over, so nothing is hidden without one", () => {
    const hiding = PRESENT_CSS.split("\n").filter((rule) => /\.(letter|shots img) \{[^}]*opacity: 0/.test(rule));
    expect(hiding).toHaveLength(2);
    for (const rule of hiding) expect(rule).toMatch(/^\[data-scripted\] \.present:not\(\.open\) /);
  });

  it("only fades for people who prefer less motion, with no confetti", () => {
    const still = PRESENT_CSS.split("\n").find((rule) => rule.startsWith("@media (prefers-reduced-motion: reduce)"));
    expect(still).toContain(".present :is(.pack, .lid, .tag, .letter, .shots img) { transition: opacity 160ms !important; }");
    expect(still).toContain(".present .bit { display: none; }");
  });

  it("throws confetti up and outwards, evenly to both sides", () => {
    const pieces = confettiStyles().map((style) => ({ x: Number(/--x:(-?[\d.]+)cqw/.exec(style)?.[1]), y: Number(/--y:(-?[\d.]+)cqw/.exec(style)?.[1]) }));
    expect(pieces.length).toBeGreaterThan(20);
    expect(pieces.every(({ y }) => y < 0)).toBe(true);
    expect(pieces.filter(({ x }) => x < 0)).toHaveLength(pieces.length / 2);
  });

  it("follows the kind of event on the landing page, with its own giver, note and photos", async () => {
    const givers = new Set<string>();
    for (const kind of SAMPLE_KINDS) {
      const { from, note } = KIND_PAGES[kind].gift;
      const present = await presentAt(KIND_PATHS[kind]);
      const words = text(present);
      expect(words, kind).toContain(`${from} gave you a photo event for over 50 guests`);
      expect(words, kind).toContain(note);
      const photos = kind === "wedding" ? "/e/demo/photos/" : `/e/demo/${kind}/photos/`;
      expect(present.match(new RegExp(`src="${photos}`, "g"))?.length, kind).toBeGreaterThanOrEqual(8);
      givers.add(from);
    }
    expect(givers.size).toBe(SAMPLE_KINDS.length);
  });
});

describe("the gift page's letter", () => {
  it("says what the gift is before anyone types a name, for the size picked", async () => {
    const present = await presentAt("/gift");
    expect(present).toContain('<span class="letter-who">A photo event</span>');
    for (const { plan, guests } of PAID_TIERS) expect(present).toContain(`<span class="guests-of of-${plan}">for ${guestRange(guests)}</span>`);
    expect(present).toContain("From <b>you</b>");
  });

  it("shows what was typed as text, never as markup, when the form comes back", async () => {
    const present = await presentAt("/gift", { tier: "guests_50", email: "someone@localhost", from_name: ' <img src=x onerror="a()"> ', note: "<b>Hi</b>" });
    expect(present).toContain("&#60;img src=x onerror=&#34;a()&#34;&#62; gave you a photo event");
    expect(present).toContain('<p class="letter-note">&#60;b&#62;Hi&#60;/b&#62;</p>');
    expect(present).not.toContain("<img src=x");
    expect(present).not.toContain("<b>Hi");
  });

  it("names the giver once there is a name", () => {
    expect(letterIntro(tidyName("  Mum \n and  Dad "))).toBe("Mum and Dad gave you a photo event");
    expect(letterIntro(tidyName("   "))).toBe("A photo event");
  });
});

describe("the gift kept for the thank-you page", () => {
  const draft = { name: "Aunt Jo", note: "Have the best day", guests: "over 50 guests" };

  it("comes back as it was typed, without an email address", () => {
    expect(parseDraft(draftText(draft))).toEqual(draft);
    expect(Object.keys(JSON.parse(draftText(draft)))).toEqual(["name", "note", "guests"]);
  });

  it("counts as nothing when it is missing, broken or half filled", () => {
    const broken = [null, "", "{", "null", "[]", '"Aunt Jo"', JSON.stringify({ ...draft, name: "" }), JSON.stringify({ ...draft, guests: "lots" }), JSON.stringify({ ...draft, guests: "100" }), JSON.stringify({ ...draft, note: 4 })];
    for (const stored of broken) expect(parseDraft(stored), String(stored)).toBeNull();
  });

  it("goes back in the form until it is paid for", () => {
    const stored = draftText(draft);
    expect(unpaidDraft(stored, null)).toEqual(draft);
    expect(unpaidDraft(stored, "")).toEqual(draft);
    expect(unpaidDraft(stored, stored)).toBeNull();
    expect(unpaidDraft(null, null)).toBeNull();
  });
});
