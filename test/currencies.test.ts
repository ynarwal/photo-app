import { describe, expect, it } from "vitest";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost, parsePack } from "../src/features/plans/packs";
import { CURRENCIES, PAID_TIERS, currencyFor, price, upgradeOffers } from "../src/features/plans/tiers";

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
    const pack = parsePack("5", "guests_250")!;
    expect(price(packCost(pack, "usd").total, "usd")).toBe("$179.95");
    expect(price(packCost(pack, "gbp").total, "gbp")).toBe("£139.95");
    expect(price(packCost(pack, "eur").total, "eur")).toBe("€155.95");
    expect(price(packCost(pack, "aud").total, "aud")).toBe("A$279.95");
  });

  it("lists every tier in each currency and the pack's counts and discounts, as PRODUCT.md has them", () => {
    for (const tier of PAID_TIERS) {
      const [usd, gbp, eur, aud] = CURRENCIES.map((currency) => price(tier.prices[currency], currency));
      expect(PRODUCT).toContain(`Up to ${tier.guests} guests: ${usd}, ${gbp}, ${eur} or ${aud}.`);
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
    const offer = upgradeOffers("guests_100").find((candidate) => candidate.plan === "guests_250");
    expect(offer?.due).toEqual({ usd: 4499 - 1749, gbp: 3499 - 1399, eur: 3899 - 1499, aud: 6999 - 2699 });
  });

  it("saves money on the pack in every currency", () => {
    const pack = parsePack("5", "guests_250")!;
    for (const currency of CURRENCIES) {
      const { total, saved } = packCost(pack, currency);
      expect(saved).toBe(pack.events * pack.tier.prices[currency] - total);
      expect(saved).toBeGreaterThan(0);
    }
  });
});
