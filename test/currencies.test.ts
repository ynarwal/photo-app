import { describe, expect, it } from "vitest";
import { CURRENCIES, PACK, PAID_TIERS, currencyFor, packPrice, price, upgradeOffers } from "../src/features/plans/tiers";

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

  it("writes the pack's whole price without pence", () => {
    expect(packPrice("usd")).toBe("$179");
    expect(packPrice("gbp")).toBe("£139");
    expect(packPrice("eur")).toBe("€155");
    expect(packPrice("aud")).toBe("A$275");
  });

  it("lists every tier and the pack in each currency, as PRODUCT.md has them", () => {
    for (const tier of PAID_TIERS) {
      const [usd, gbp, eur, aud] = CURRENCIES.map((currency) => price(tier.prices[currency], currency));
      expect(PRODUCT).toContain(`Up to ${tier.guests} guests: ${usd}, ${gbp}, ${eur} or ${aud}.`);
    }
    expect(PRODUCT).toContain(`for ${packPrice("usd")}, ${packPrice("gbp")}, ${packPrice("eur")} or ${packPrice("aud")}, paid once`);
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
    for (const currency of CURRENCIES) {
      expect(PACK.saved[currency]).toBe(PACK.events * PACK.tier.prices[currency] - PACK.prices[currency]);
      expect(PACK.saved[currency]).toBeGreaterThan(0);
    }
  });
});
