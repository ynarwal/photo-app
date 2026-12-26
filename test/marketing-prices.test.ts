import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { KIND_PATHS } from "../src/features/demo";
import { BIG_TIER, LEGACY_TIERS, PAID_TIERS, price, type Currency } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const PRICED_PAGES = ["/", ...Object.values(KIND_PATHS), "/pricing", "/gift"];
const OTHER_PAGES = ["/organisers", "/demo", "/privacy", "/terms", "/login", "/feedback"];
const COUNTRIES: [Currency, string][] = [["usd", "US"], ["gbp", "GB"], ["eur", "IE"], ["aud", "AU"]];
const OLD_BIG_PRICES = { usd: 6999, gbp: 5499, eur: 5999, aud: 10799 };
const OLD_WORDS = [/\b(100|250|500)(-| )guests?\b/i, /up to (100|250|500) (guests|people)/i, /\b(10|25|50),000 photos/i, /\b(10|20|25)% (off|to|less)/i, /six sizes|five sizes/i];

async function open(path: string, country: string): Promise<string> {
  const res = await exports.default.fetch(new Request(`${ORIGIN}${path}`, { cf: { country } as never }));
  expect(res.status, path).toBe(200);
  return res.text();
}

// What a visitor, a screen reader or a search engine reads: the text, the labels and the descriptions.
function wordsOf(page: string): string {
  const spoken = [...page.matchAll(/(?:aria-label|content|alt|placeholder|data-say-[a-z]+)="([^"]*)"/g)].map((match) => match[1]);
  const shown = page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<\/?b>/g, "").replace(/<[^>]+>/g, " ");
  return [shown, ...spoken].join(" ").replace(/\s+/g, " ");
}

it("covers every page in the sitemap", async () => {
  const sitemap = await (await exports.default.fetch(`${ORIGIN}/sitemap.xml`)).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]!).pathname);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter((path) => ![...PRICED_PAGES, ...OTHER_PAGES].includes(path))).toEqual([]);
});

describe.each(COUNTRIES)("marketing pages in %s", (currency, country) => {
  it.each(PRICED_PAGES)("%s shows the price of every size on sale", async (path) => {
    const words = wordsOf(await open(path, country));
    for (const tier of PAID_TIERS) expect(words).toContain(price(tier.prices[currency], currency));
    expect(words).toMatch(/over 50 guests/i);
  });

  it.each([...PRICED_PAGES, ...OTHER_PAGES])("%s has none of the old prices, sizes or discounts", async (path) => {
    const words = wordsOf(await open(path, country));
    const oldPrices = [...LEGACY_TIERS.map((tier) => tier.prices[currency]), OLD_BIG_PRICES[currency]].map((amount) => price(amount, currency));
    expect(oldPrices.filter((label) => words.includes(label))).toEqual([]);
    expect(OLD_WORDS.map((pattern) => pattern.exec(words)?.[0]).filter(Boolean)).toEqual([]);
  });
});

it.each([["US", "$65.50"], ["GB", "£51.25"], ["IE", "€56.95"], ["AU", "A$99.70"]])("offers 5 events of the biggest size on /organisers in %s for %s", async (country, total) => {
  const page = await open("/organisers", country);
  expect(page).toContain(`<b>${total}</b>`);
  expect(page).toContain(`value="${BIG_TIER.plan}" checked`);
  expect(wordsOf(page)).toContain("30% to 50%");
});
