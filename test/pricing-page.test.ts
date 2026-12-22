import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { packOffer, PHOTO_LIMITS } from "../src/features/plans";
import { PAID_TIERS } from "../src/features/plans/tiers";
import { PRICING_COMPARISON, PRICING_NOTE, PRICING_OVER, PRICING_QUESTIONS, questions } from "../src/pages/landing-copy";
import { pricingPage } from "../src/pages/pricing";

const ORIGIN = "https://example.com";
const TIER_ROW = /<span class="title">Up to (\d+) guests<\/span><span class="price">([^<]+)<\/span>/g;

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

  const cells = (page: string, feature: string) => page.split(`<th scope="row">${feature}</th>`)[1]?.split("</tr>")[0]?.match(/(?<=>)[^<]+(?=<\/td>)/g);

  it("lists every tier, what's included, the limits, packs and gifts", async () => {
    const page = await (await visit("/pricing")).text();
    expect([...page.matchAll(TIER_ROW)].map((m) => [m[1], m[2]])).toEqual([
      ["10", "Free"],
      ["25", "$2.49"],
      ["50", "$7.49"],
      ["100", "$17.49"],
      ["250", "$44.99"],
      ["500", "$69.99"],
    ]);
    const photos = [...page.matchAll(/<span class="title">Up to (\d+) guests<\/span><span class="price">[^<]+<\/span><span class="photos">([\d,]+) photos<\/span>/g)];
    const enforced = [PHOTO_LIMITS.free, ...PAID_TIERS.map((tier) => PHOTO_LIMITS[tier.plan])];
    expect(photos.map((m) => Number(m[2]?.replaceAll(",", "")))).toEqual(enforced);
    expect(photos.map((m) => m[2])).toEqual(["2,000", "2,500", "5,000", "10,000", "25,000", "50,000"]);
    for (const { feature, free, paid } of PRICING_COMPARISON) expect(cells(page, feature)).toEqual([free, paid]);
    expect(cells(page, "Short video clips, up to 30 seconds")).toEqual(["No", "Yes"]);
    for (const words of [PRICING_OVER, PRICING_NOTE, packOffer("usd")]) expect(page).toContain(words);
    expect(page).toContain('<a href="/login?next=/host/packs">See event packs</a>');
    expect(page).toContain('<dialog id="signin-sheet"');
    expect(page).toContain('<h2>Paying for someone else’s event?</h2><p>Pick how many guests, type their email and a short note, and pay, with no sign-in. They get it by email, and it never expires.</p><a href="/gift">Give an event</a>');
    expect(pricingPage(true)).toContain('<a href="/host/packs">See event packs</a>');
    expect(pricingPage(true)).not.toContain('<dialog id="signin-sheet"');
  });

  it("shows prices in the visitor's currency", async () => {
    const page = await (await visit("/pricing", "GB")).text();
    expect([...page.matchAll(TIER_ROW)].map((m) => m[2])).toEqual(["Free", "£1.99", "£5.99", "£13.99", "£34.99", "£54.99"]);
    expect(page).toContain(packOffer("gbp"));
    expect(page).toContain("from £1.99");
  });

  it("answers the pricing questions, open", async () => {
    const page = await (await visit("/pricing")).text();
    const open = [...page.matchAll(/<details open><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g)].map((m) => [m[1], m[2]]);
    const answers = new Map(questions("usd").map(([q, a]) => [q, a]));
    expect(open).toEqual(PRICING_QUESTIONS.map((q) => [q, answers.get(q)]));
  });
});
