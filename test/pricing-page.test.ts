import { exports } from "cloudflare:workers";
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import worker from "../src/index";
import { describe, expect, it } from "vitest";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";
import { PHOTO_LIMITS } from "../src/features/plans";
import { CURRENCIES, FREE_LIMIT, PAID_TIERS, price } from "../src/features/plans/tiers";
import { questions } from "../src/pages/landing-copy";
import { pricingPage } from "../src/pages/pricing";
import { PRICING_EVERY_EVENT, PRICING_NOTES, PRICING_PAID_EVENTS, PRICING_QUESTIONS } from "../src/pages/pricing-copy";
import { PRICING_CSS } from "../src/pages/pricing-styles";

const ORIGIN = "https://example.com";
const SIZE_CARD = /<input type="radio" name="size" value="(\d+)"( checked)?><span class="size-card"><span class="who">((?:Over )?<b>\d+<\/b>) guests<\/span> <span class="cost">([^<]+)<\/span>/g;
const READOUT = /<div class="read" data-size="(\d+)"><p class="size-price">([^<]+?)( <span>once<\/span>)?<\/p><p class="size-facts"><span>((?:Up to|Over) \d+) guests add photos, and just looking is free\.<\/span> <span>(Room for [\d,]+ photos|The most room for photos), kept for ([^<.]+)\.<\/span><\/p><\/div>/g;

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

  const cards = (page: string) => [...page.matchAll(SIZE_CARD)].map(([, value, , guests, label]) => ({ value, guests: guests?.replace(/<\/?b>/g, ""), label }));

  it("offers every size as a choice, with the free one chosen", async () => {
    const page = await (await visit("/pricing")).text();
    expect(cards(page)).toEqual([
      { value: "10", guests: "10", label: "Free" },
      { value: "25", guests: "25", label: "$2.49" },
      { value: "50", guests: "50", label: "$7.49" },
      { value: "500", guests: "Over 50", label: "$22.99" },
    ]);
    expect([...page.matchAll(SIZE_CARD)].filter(([, , checked]) => checked).map(([, value]) => value)).toEqual([String(FREE_LIMIT)]);
    expect(page).toContain("<legend>How many guests will add photos, at most?</legend>");
  });

  it("says what each size costs, holds and is kept for, as the limits have it", async () => {
    const page = await (await visit("/pricing")).text();
    const readouts = [...page.matchAll(READOUT)].map(([, size, label, once, guests, photos, kept]) => ({ size, label, isOnce: once !== undefined, guests, photos, kept }));
    expect(readouts).toEqual([
      { size: "10", label: "Free", isOnce: false, guests: "Up to 10", photos: "Room for 2,000 photos", kept: "30 days" },
      { size: "25", label: "$2.49", isOnce: true, guests: "Up to 25", photos: "Room for 2,500 photos", kept: "90 days" },
      { size: "50", label: "$7.49", isOnce: true, guests: "Up to 50", photos: "Room for 5,000 photos", kept: "90 days" },
      { size: "500", label: "$22.99", isOnce: true, guests: "Over 50", photos: "The most room for photos", kept: "90 days" },
    ]);
    const enforced = [PHOTO_LIMITS.free, ...PAID_TIERS.map((tier) => PHOTO_LIMITS[tier.plan])];
    expect(readouts.slice(0, -1).map(({ photos }) => Number(photos?.replace(/\D/g, "")))).toEqual(enforced.slice(0, -1));
    expect(Math.max(...enforced)).toBe(enforced.at(-1));
    expect([FREE_KEPT_DAYS, PAID_KEPT_DAYS]).toEqual([30, 90]);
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
    expect(PRICING_EVERY_EVENT.features).toEqual(["Uploads, likes and comments", "Albums and photo challenges", "Every photo in full size, or all of them in one zip", "Kept for at least 30 days"]);
    expect(PRICING_PAID_EVENTS.features.map(({ name }) => name)).toEqual(["Slideshow", "Guestbook", "You see it first", "Private", "Surprise reveal", "Kept for 90 days"]);
    expect(paidEvents).toContain("Three times as long as a free event.");
    expect(PAID_KEPT_DAYS / FREE_KEPT_DAYS).toBe(3);
    for (const { question, answer } of PRICING_NOTES) expect(page).toContain(`<p><b>${question}</b> ${answer}</p>`);
  });

  it("lists photo locations among the paid features only while the site flag is on", async () => {
    const line = "<li><b>Photo locations</b> <span>Save where new photos were taken, to see them on a map. Off unless you turn it on.</span></li>";
    const visitWith = async (withEnv: Env) => {
      const ctx = createExecutionContext();
      const response = await worker.fetch(new Request(`${ORIGIN}/pricing`), withEnv, ctx);
      await waitOnExecutionContext(ctx);
      return response.text();
    };
    const on = await visitWith({ ...env, FEATURE_FLAG_PHOTO_LOCATION: "on" });
    expect(on).toContain(`<li><b>Surprise reveal</b> <span>Pick when guests see each other’s photos.</span></li>${line}<li><b>Kept for 90 days</b>`);
    for (const off of [await visitWith({ ...env, FEATURE_FLAG_PHOTO_LOCATION: "off" }), await visitWith(env)]) {
      expect(off).not.toMatch(/photo locations|where new photos were taken|on a map/i);
      expect(off).toBe(pricingPage(false, ORIGIN));
    }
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

  it("shows every price in the visitor's currency", async () => {
    const page = await (await visit("/pricing", "GB")).text();
    expect(cards(page).map(({ label }) => label)).toEqual(["Free", "£1.99", "£5.99", "£17.99"]);
    expect(page).toContain("from £1.99");
    for (const currency of CURRENCIES) {
      const priced = pricingPage(false, ORIGIN, currency);
      const expected = ["Free", ...PAID_TIERS.map((tier) => price(tier.prices[currency], currency))];
      expect(cards(priced).map(({ label }) => label), currency).toEqual(expected);
      expect([...priced.matchAll(READOUT)].map(([, , label]) => label), currency).toEqual(expected);
      expect(priced, currency).toContain('<h2>Running several events?</h2><p class="offer-price">30% to 50% off <span>from 3 events</span></p><p>Pick any size and how many events. The more you buy, the less each one costs. Pay once, and they never expire.</p>');
    }
  });

  it("answers the pricing questions, open", async () => {
    const page = await (await visit("/pricing")).text();
    const open = [...page.matchAll(/<details open><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g)].map((m) => [m[1], m[2]]);
    const answers = new Map(questions("usd").map(([q, a]) => [q, a]));
    expect(open).toEqual(PRICING_QUESTIONS.map((q) => [q, answers.get(q)]));
  });
});
