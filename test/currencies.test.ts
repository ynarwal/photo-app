import { describe, expect, it } from "vitest";
import type { Plan } from "../src/core/event";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost, parsePack } from "../src/features/plans/packs";
import { BIG_TIER, CURRENCIES, PAID_TIERS, currencyFor, price, upgradeOffers } from "../src/features/plans/tiers";

const PRODUCT = Object.values(import.meta.glob<string>("../PRODUCT.md", { query: "?raw", import: "default", eager: true }))[0]!;

describe("currencyFor", () => {
  it("gives pounds in the UK, Australian dollars in Australia and euros where the euro is used", () => {
    expect(currencyFor("GB")).toBe("gbp");
    expect(currencyFor("AU")).toBe("aud");
    expect(currencyFor("DE")).toBe("eur");
    expect(currencyFor("BG")).toBe("eur");
    expect(currencyFor("XK")).toBe("eur");
  });

  it("gives US dollars everywhere else, and when the country is unknown", () => {
    expect(currencyFor("US")).toBe("usd");
    expect(currencyFor("CA")).toBe("usd");
    expect(currencyFor("CH")).toBe("usd");
    expect(currencyFor(undefined)).toBe("usd");
    expect(currencyFor("")).toBe("usd");
  });
});

describe("prices", () => {
  it("writes each currency with its symbol", () => {
    expect(price(1399, "gbp")).toBe("£13.99");
    expect(price(229, "eur")).toBe("€2.29");
    expect(price(10799, "aud")).toBe("A$107.99");
    expect(price(500, "usd")).toBe("$5.00");
  });

  it("writes a pack's price with its pence, as Stripe charges it", () => {
    const pack = parsePack("5", "guests_500")!;
    expect(price(packCost(pack, "usd").total, "usd")).toBe("$65.50");
    expect(price(packCost(pack, "gbp").total, "gbp")).toBe("£51.25");
    expect(price(packCost(pack, "eur").total, "eur")).toBe("€56.95");
    expect(price(packCost(pack, "aud").total, "aud")).toBe("A$99.70");
  });

  it("lists every tier in each currency and the pack's counts and discounts, as PRODUCT.md has them", () => {
    for (const tier of PAID_TIERS) {
      const [usd, gbp, eur, aud] = CURRENCIES.map((currency) => price(tier.prices[currency], currency));
      const size = tier === BIG_TIER ? "Over 50 guests" : `Up to ${tier.guests} guests`;
      expect(PRODUCT).toContain(`${size}: ${usd}, ${gbp}, ${eur} or ${aud}.`);
    }
    const [first, second, third, fourth] = PACK_DISCOUNTS;
    expect(PRODUCT).toContain(`can buy a pack: ${PACK_COUNTS.slice(0, -1).join(", ")} or ${PACK_COUNTS.at(-1)} events of one guest size, paid once.`);
    expect(PRODUCT).toContain(`${first.percent}% off from ${first.from} events, ${second.percent}% off from ${second.from}, ${third.percent}% off from ${third.from} and ${fourth.percent}% off from ${fourth.from}.`);
  });

  it("costs more for each bigger tier in every currency, so every upgrade charges something", () => {
    for (const currency of CURRENCIES) {
      const amounts = PAID_TIERS.map((tier) => tier.prices[currency]);
      expect(amounts).toEqual([...amounts].sort((a, b) => a - b));
      for (const plan of ["free", ...PAID_TIERS.map((tier) => tier.plan)] as const) {
        for (const offer of upgradeOffers(plan)) expect(offer.due[currency]).toBeGreaterThan(0);
      }
    }
  });

  it("charges an upgrade the difference between the two tiers in each currency", () => {
    const due = (plan: Plan) => upgradeOffers(plan).map((offer) => [offer.plan, offer.due]);
    expect(due("guests_25")).toEqual([
      ["guests_50", { usd: 500, gbp: 400, eur: 420, aud: 750 }],
      ["guests_500", { usd: 2050, gbp: 1600, eur: 1770, aud: 3100 }],
    ]);
    expect(due("guests_50")).toEqual([["guests_500", { usd: 1550, gbp: 1200, eur: 1350, aud: 2350 }]]);
  });

  it("saves money on the pack in every currency", () => {
    const pack = parsePack("5", "guests_500")!;
    for (const currency of CURRENCIES) {
      const { total, saved } = packCost(pack, currency);
      expect(saved).toBe(pack.events * pack.tier.prices[currency] - total);
      expect(saved).toBeGreaterThan(0);
    }
  });
});
