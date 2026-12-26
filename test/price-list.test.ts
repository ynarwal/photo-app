import { describe, expect, it } from "vitest";
import type { Plan } from "../src/core/event";
import { PACK_COUNTS, packCost, parsePack, percentOff } from "../src/features/plans/packs";
import { currentTier, GUEST_LIMITS, guestRange, HELD_PAST, MOST_PHOTOS, namedPhotos, PAID_TIERS, PHOTO_LIMITS, planName, priceList, soldTier, upgradeOffers, type Currency } from "../src/features/plans/tiers";

const LEGACY_PLANS: Plan[] = ["guests_100", "guests_250"];

describe("the price list", () => {
  it.each([
    ["usd", ["Free", "$2.49", "$7.49", "$22.99"]],
    ["gbp", ["Free", "£1.99", "£5.99", "£17.99"]],
    ["eur", ["Free", "€2.29", "€6.49", "€19.99"]],
    ["aud", ["Free", "A$3.99", "A$11.49", "A$34.99"]],
  ] as [Currency, string[]][])("has four sizes in %s", (currency, labels) => {
    expect(priceList(currency).map(({ label }) => label)).toEqual(labels);
    expect(priceList(currency).map(({ guests }) => guestRange(guests))).toEqual(["up to 10 guests", "up to 25 guests", "up to 50 guests", "over 50 guests"]);
  });

  it("names how many photos each size holds, except the biggest", () => {
    expect(priceList("usd").map(({ photos }) => namedPhotos(photos) ?? MOST_PHOTOS)).toEqual(["2,000 photos", "2,500 photos", "5,000 photos", "The most room for photos"]);
  });
});

describe("a pack of 5", () => {
  it.each([
    ["guests_25", [5 * 141, 5 * 113, 5 * 130, 5 * 227], [540, 430, 495, 860]],
    ["guests_50", [5 * 426, 5 * 341, 5 * 369, 5 * 654], [1615, 1290, 1400, 2475]],
    ["guests_500", [6550, 5125, 5695, 9970], [4945, 3870, 4300, 7525]],
  ])("costs 43%% less than 5 single events for %s in each currency", (plan, totals, savings) => {
    const pack = parsePack("5", plan)!;
    const costs = (["usd", "gbp", "eur", "aud"] as Currency[]).map((currency) => packCost(pack, currency));
    expect(costs.map(({ total }) => total)).toEqual(totals);
    expect(costs.map(({ saved }) => saved)).toEqual(savings);
  });

  it("never costs less for each event when fewer are bought", () => {
    const discounts = PACK_COUNTS.map(percentOff);
    expect(discounts).toEqual([...discounts].sort((a, b) => a - b));
  });
});

describe("what an event can move up to", () => {
  const offers = (plan: Plan) => upgradeOffers(plan).map(({ plan: to, due }) => [to, due.usd, due.gbp, due.eur, due.aud]);

  it("offers every size to a free event at its full price", () => {
    expect(offers("free")).toEqual([
      ["guests_25", 249, 199, 229, 399],
      ["guests_50", 749, 599, 649, 1149],
      ["guests_500", 2299, 1799, 1999, 3499],
    ]);
  });

  it("offers a paid event the bigger sizes at the difference", () => {
    expect(offers("guests_25")).toEqual([
      ["guests_50", 500, 400, 420, 750],
      ["guests_500", 2050, 1600, 1770, 3100],
    ]);
    expect(offers("guests_50")).toEqual([["guests_500", 1550, 1200, 1350, 2350]]);
  });

  it.each(["guests_100", "guests_250", "guests_500", "before_pricing"] as Plan[])("offers nothing to an event on %s", (plan) => {
    expect(offers(plan)).toEqual([]);
  });
});

describe("a plan no longer sold", () => {
  it.each(LEGACY_PLANS)("gives %s the limits and the name of the biggest size", (plan) => {
    expect(GUEST_LIMITS[plan]).toBe(500);
    expect(PHOTO_LIMITS[plan as "guests_100"]).toBe(50_000);
    expect(planName(plan)).toBe("Over 50 guests");
    expect(currentTier(plan)?.plan).toBe("guests_500");
  });

  it.each(LEGACY_PLANS)("can't be bought as %s any more", (plan) => {
    expect(soldTier(plan)).toBeNull();
    expect(PAID_TIERS.map((tier) => tier.plan)).not.toContain(plan);
  });
});

describe("the guests past whom photos are held", () => {
  it("are none on the biggest size, however it was bought, since there is no bigger size to move up to", () => {
    expect((["guests_100", "guests_250", "guests_500"] as Plan[]).map((plan) => HELD_PAST[plan])).toEqual([null, null, null]);
    expect(HELD_PAST.before_pricing).toBeNull();
  });

  it("are those past the limit on the smaller sizes", () => {
    expect((["free", "guests_25", "guests_50"] as Plan[]).map((plan) => HELD_PAST[plan])).toEqual([10, 25, 50]);
  });
});
