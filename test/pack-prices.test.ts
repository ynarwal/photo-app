import { describe, expect, it } from "vitest";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost, parsePack, percentOff, type Pack } from "../src/features/plans/packs";
import { BIG_TIER, CURRENCIES, PAID_TIERS, boughtTier, soldTier } from "../src/features/plans/tiers";

const everyPack: Pack[] = PAID_TIERS.flatMap((tier) => PACK_COUNTS.map((events) => ({ events, tier })));

describe("what a pack costs", () => {
  it("sells the agreed counts, at the agreed discounts", () => {
    expect(PACK_COUNTS).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50]);
    expect(PACK_COUNTS.map(percentOff)).toEqual([30, 30, 43, 43, 43, 43, 43, 45, 45, 50, 50, 50]);
    expect(PACK_DISCOUNTS.every(({ from }) => PACK_COUNTS.includes(from))).toBe(true);
  });

  it("charges 5 events for over 50 guests as the owner agreed", () => {
    const pack = parsePack("5", BIG_TIER)!;
    expect(CURRENCIES.map((currency) => packCost(pack, currency).total)).toEqual([6550, 5125, 5695, 9970]);
  });

  it("rounds each event down to the cent, then multiplies", () => {
    const pack = parsePack("10", BIG_TIER)!;
    expect(packCost(pack, "usd")).toEqual({ each: 1264, total: 12640, saved: 10350 });
    expect(packCost(pack, "aud")).toEqual({ each: 1924, total: 19240, saved: 15750 });
  });

  it("matches the rule for every size, count and currency, always saving money", () => {
    for (const pack of everyPack) {
      for (const currency of CURRENCIES) {
        const single = pack.tier.prices[currency];
        const { each, total, saved } = packCost(pack, currency);
        const name = `${pack.events} x ${pack.tier.plan} in ${currency}`;
        const exact = (single * (100 - percentOff(pack.events))) / 100;
        expect(Number.isInteger(each), name).toBe(true);
        expect(exact - each, name).toBeGreaterThanOrEqual(0);
        expect(exact - each, name).toBeLessThan(1);
        expect(total, name).toBe(each * pack.events);
        expect(total + saved, name).toBe(single * pack.events);
        expect(saved, name).toBeGreaterThan(0);
      }
    }
  });

  it("costs more for more events, and never more for each, in every size and currency", () => {
    for (const tier of PAID_TIERS) {
      for (const currency of CURRENCIES) {
        const costs = PACK_COUNTS.map((events) => packCost({ events, tier }, currency));
        costs.slice(1).forEach((cost, i) => {
          const name = `${PACK_COUNTS[i + 1]} x ${tier.plan} in ${currency}`;
          expect(cost.total, name).toBeGreaterThan(costs[i]!.total);
          expect(cost.each, name).toBeLessThanOrEqual(costs[i]!.each);
        });
      }
    }
  });

  it("costs more for a bigger size at the same count, in every currency", () => {
    for (const events of PACK_COUNTS) {
      for (const currency of CURRENCIES) {
        const totals = PAID_TIERS.map((tier) => packCost({ events, tier }, currency).total);
        expect(new Set(totals).size).toBe(totals.length);
        expect(totals).toEqual([...totals].sort((a, b) => a - b));
      }
    }
  });
});

describe("reading a pack's count and size", () => {
  it("reads every pack on sale", () => {
    for (const { events, tier } of everyPack) expect(parsePack(String(events), soldTier(tier.plan))).toEqual({ events, tier });
  });

  it.each([null, undefined, "", "0", "1", "2", "11", "49", "51", "100", "-5", "5.0", " 5", "05", "5e0", "five", 5])("refuses %j events", (events) => {
    expect(parsePack(events, BIG_TIER)).toBeNull();
  });

  it.each([null, undefined, "", "free", "before_pricing", "guests_1000", "GUESTS_100", "100", 100])("refuses the size %j", (plan) => {
    expect(parsePack("5", soldTier(plan))).toBeNull();
    expect(parsePack("5", boughtTier(plan))).toBeNull();
  });

  it.each(["guests_100", "guests_250"])("reads %s, no longer sold, only from a purchase already made", (plan) => {
    expect(parsePack("5", soldTier(plan))).toBeNull();
    expect(parsePack("5", boughtTier(plan))?.tier).toMatchObject({ plan, guests: BIG_TIER.guests });
  });
});
