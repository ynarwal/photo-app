import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { DAY_MS, EVENT_LIFETIME_MS, PAID_EVENT_LIFETIME_MS } from "../src/core/event";
import { CLIP_MAX_SECONDS } from "../src/features/photo-files/clips/upload";
import { PHOTO_LIMITS } from "../src/features/plans";
import { CURRENCIES, FREE_LIMIT, PAID_TIERS, PACK, packPrice, price } from "../src/features/plans/tiers";
import { questions } from "../src/pages/landing-copy";
import { pricingPage } from "../src/pages/pricing";
import { PRICING_EVERY_EVENT, PRICING_NOTES, PRICING_PAID_EVENTS, PRICING_QUESTIONS } from "../src/pages/pricing-copy";
import { PRICING_CSS } from "../src/pages/pricing-styles";

const ORIGIN = "https://example.com";
const SIZE_CARD = /<input type="radio" name="size" value="(\d+)"( checked)?><span class="size-card"><span class="who"><b>(\d+)<\/b> guests<\/span> <span class="cost">([^<]+)<\/span>/g;
const READOUT = /<div class="read" data-size="(\d+)"><p class="size-price">([^<]+?)( <span>once<\/span>)?<\/p><p class="size-facts"><span>Up to (\d+) guests add photos, and just looking is free\.<\/span> <span>Room for ([\d,]+) photos, kept for ([^<.]+)\.<\/span><\/p><\/div>/g;

function visit(path: string, country: string | null = null): Promise<Response> {
  const cf: CfProperties = country ? { country } : {};
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { redirect: "manual", cf }));
}

function tag(page: string, pattern: RegExp): string {
  return pattern.exec(page)?.[1] ?? "";
}

describe("the pricing page", () => {
  it("has its own title, description, canonical and heading", async () => {
    const response = await visit("/pricing");
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(tag(page, /<title>([^<]*)<\/title>/)).toBe("Pricing: everyone.camera");
    const description = tag(page, /<meta name="description" content="([^"]*)">/);
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(description.length).toBeLessThanOrEqual(180);
    expect(description).toContain("Events of up to 10 guests are free.");
    expect(description).toContain("from $2.49");
    expect(page).toContain(`<link rel="canonical" href="${ORIGIN}/pricing">`);
    expect(tag(page, /<meta property="og:title" content="([^"]*)">/)).toBe("Pricing: everyone.camera");
    expect(tag(page, /<meta property="og:description" content="([^"]*)">/)).toBe(description);
    expect(page).toContain('<h1 id="pricing-title">Small events are free.\nBigger ones pay once.</h1>');
  });

  const cards = (page: string) => [...page.matchAll(SIZE_CARD)].map(([, value, , guests, label]) => ({ value, guests, label }));

  it("offers every size as a choice, with the free one chosen", async () => {
    const page = await (await visit("/pricing")).text();
    expect(cards(page)).toEqual([
      { value: "10", guests: "10", label: "Free" },
      { value: "25", guests: "25", label: "$2.49" },
      { value: "50", guests: "50", label: "$7.49" },
      { value: "100", guests: "100", label: "$17.49" },
      { value: "250", guests: "250", label: "$44.99" },
      { value: "500", guests: "500", label: "$69.99" },
    ]);
    expect([...page.matchAll(SIZE_CARD)].filter(([, , checked]) => checked).map(([, value]) => value)).toEqual([String(FREE_LIMIT)]);
    expect(page).toContain("<legend>How many guests will add photos, at most?</legend>");
  });

  it("says what each size costs, holds and is kept for, as the limits have it", async () => {
    const page = await (await visit("/pricing")).text();
    const readouts = [...page.matchAll(READOUT)].map(([, size, label, once, guests, photos, kept]) => ({ size, label, isOnce: once !== undefined, guests, photos, kept }));
    expect(readouts).toEqual([
      { size: "10", label: "Free", isOnce: false, guests: "10", photos: "2,000", kept: "90 days" },
      { size: "25", label: "$2.49", isOnce: true, guests: "25", photos: "2,500", kept: "a year" },
      { size: "50", label: "$7.49", isOnce: true, guests: "50", photos: "5,000", kept: "a year" },
      { size: "100", label: "$17.49", isOnce: true, guests: "100", photos: "10,000", kept: "a year" },
      { size: "250", label: "$44.99", isOnce: true, guests: "250", photos: "25,000", kept: "a year" },
      { size: "500", label: "$69.99", isOnce: true, guests: "500", photos: "50,000", kept: "a year" },
    ]);
    const enforced = [PHOTO_LIMITS.free, ...PAID_TIERS.map((tier) => PHOTO_LIMITS[tier.plan])];
    expect(readouts.map(({ photos }) => Number(photos?.replaceAll(",", "")))).toEqual(enforced);
    expect([EVENT_LIFETIME_MS / DAY_MS, PAID_EVENT_LIFETIME_MS / DAY_MS]).toEqual([90, 365]);
  });

  it("shows the checked size's price without a script, for as many sizes as there are", () => {
    for (let place = 1; place <= PAID_TIERS.length + 1; place++) {
      expect(PRICING_CSS).toContain(`.price-sizes:has(.size:nth-child(${place}) :checked) .read:nth-child(${place}) { visibility: visible; }`);
    }
    expect(PRICING_CSS).toContain(`grid-template-columns: repeat(${PAID_TIERS.length + 1}, minmax(0, 1fr))`);
    expect(pricingPage(false)).toMatch(/<div class="photo-sheet" data-needs-script hidden>/);
  });

  it("lists what every event gets and what paid events also get", async () => {
    const page = await (await visit("/pricing")).text();
    const everyEvent = PRICING_EVERY_EVENT.features.map((feature) => `<li>${feature}</li>`).join("");
    const paidEvents = PRICING_PAID_EVENTS.features.map(({ name, text }) => `<li><b>${name}</b> <span>${text}</span></li>`).join("");
    expect(page).toContain(`<h3>Every event, free or paid</h3><ul>${everyEvent}</ul>`);
    expect(page).toContain(`<h3>Paid events also get</h3><ul>${paidEvents}</ul>`);
    expect(PRICING_EVERY_EVENT.features).toEqual(["Uploads, likes and comments", "Albums and photo challenges", "Every photo in full size, or all of them in one zip", "Kept for at least 90 days"]);
    expect(PRICING_PAID_EVENTS.features.map(({ name }) => name)).toEqual(["Slideshow", "Short videos", "Guestbook", "You see it first", "Private", "Surprise reveal", "Kept for a year"]);
    expect(paidEvents).toContain("Four times as long as a free event.");
    expect(Math.floor(PAID_EVENT_LIFETIME_MS / EVENT_LIFETIME_MS)).toBe(4);
    expect(paidEvents).toContain(`Guests add clips of up to ${CLIP_MAX_SECONDS} seconds.`);
    for (const { question, answer } of PRICING_NOTES) expect(page).toContain(`<p><b>${question}</b> ${answer}</p>`);
  });

  it("offers packs and gifts, and lets a signed-out visitor sign in on the page", async () => {
    const page = await (await visit("/pricing")).text();
    expect(page).toContain('<a href="/login?next=/host/packs">See event packs</a>');
    expect(page).toContain('<dialog id="signin-sheet"');
    expect(page).toContain('<h2>Paying for someone else’s event?</h2><p>Pick how many guests, type their email and a short note, and pay, with no sign-in. They get it by email, and it never expires.</p><a href="/gift">Give an event</a>');
    expect(pricingPage(true)).toContain('<a href="/host/packs">See event packs</a>');
    expect(pricingPage(true)).not.toContain('<dialog id="signin-sheet"');
  });

  it("starts an event from the price and from the end of the page, after signing in if needed", () => {
    const starts = (page: string) => [...page.matchAll(/<a class="cta" href="([^"]+)">Create an event<\/a>/g)].map(([, href]) => href);
    expect(starts(pricingPage(false))).toEqual(["/login?next=/host/new", "/login?next=/host/new"]);
    expect(starts(pricingPage(true))).toEqual(["/host/new", "/host/new"]);
  });

  it("draws the photos from the sample wedding", async () => {
    const [, sources = ""] = /<canvas aria-hidden="true" data-photos="([^"]+)">/.exec(pricingPage(false)) ?? [];
    const photos = sources.split(" ");
    expect(photos).toHaveLength(15);
    for (const photo of photos) expect((await visit(photo)).headers.get("content-type"), photo).toBe("image/svg+xml");
  });

  it("shows every price and the pack's saving in the visitor's currency", async () => {
    const page = await (await visit("/pricing", "GB")).text();
    expect(cards(page).map(({ label }) => label)).toEqual(["Free", "£1.99", "£5.99", "£13.99", "£34.99", "£54.99"]);
    expect(page).toContain("from £1.99");
    for (const currency of CURRENCIES) {
      const priced = pricingPage(false, ORIGIN, currency);
      const expected = ["Free", ...PAID_TIERS.map((tier) => price(tier.prices[currency], currency))];
      expect(cards(priced).map(({ label }) => label), currency).toEqual(expected);
      expect([...priced.matchAll(READOUT)].map(([, , label]) => label), currency).toEqual(expected);
      expect(priced).toContain(`<p class="offer-price">${packPrice(currency)} <span>for ${PACK.events} events</span></p><p>Each one is for up to ${PACK.tier.guests} guests. Paid once, and you save ${price(PACK.saved[currency], currency)}.</p>`);
    }
  });

  it("answers the pricing questions, open", async () => {
    const page = await (await visit("/pricing")).text();
    const open = [...page.matchAll(/<details open><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g)].map((m) => [m[1], m[2]]);
    const answers = new Map(questions("usd").map(([q, a]) => [q, a]));
    expect(open).toEqual(PRICING_QUESTIONS.map((q) => [q, answers.get(q)]));
  });
});
