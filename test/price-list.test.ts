import { describe, expect, it } from "vitest";
import type { Plan } from "../src/core/event";
import { PACK_COUNTS, packCost, parsePack, percentOff } from "../src/features/plans/packs";
import { boughtTier, currentTier, GUEST_LIMITS, guestRange, MOST_PHOTOS, namedPhotos, PAID_TIERS, paymentDue, PHOTO_LIMITS, planName, priceList, shownGuestLimit, soldTier, upgradeOffers, type Currency } from "../src/features/plans/tiers";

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
    const pack = parsePack("5", soldTier(plan))!;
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

  it.each(LEGACY_PLANS)("can't be bought any more, but %s is still read from a purchase", (plan) => {
    expect(soldTier(plan)).toBeNull();
    expect(PAID_TIERS.map((tier) => tier.plan)).not.toContain(plan);
    expect(boughtTier(plan)?.plan).toBe(plan);
  });
});

describe("the limit of the biggest size", () => {
  it("is shown only once an event has 400 guests", () => {
    expect([0, 51, 399, 400, 501].map((counted) => shownGuestLimit("guests_500", counted))).toEqual([null, null, null, 500, 500]);
    expect(shownGuestLimit("guests_250", 251)).toBeNull();
  });

  it("is always shown on the smaller sizes", () => {
    expect((["free", "guests_25", "guests_50"] as Plan[]).map((plan) => shownGuestLimit(plan, 0))).toEqual([10, 25, 50]);
  });
});

describe("what a payment should have been", () => {
  const due = (plan: Plan, bought: string, amount: number, currency: Currency = "usd") => paymentDue(plan, { tier: boughtTier(bought)!, amount, currency });

  it("takes the old price of the biggest size as right, from a Checkout page opened before it got cheaper", () => {
    expect(due("free", "guests_500", 6999)).toBe(6999);
    expect(due("free", "guests_500", 10799, "aud")).toBe(10799);
    expect(due("guests_50", "guests_500", 6250)).toBe(6250);
  });

  it("asks for today's price for any other amount", () => {
    expect(due("free", "guests_500", 7000)).toBe(2299);
    expect(due("guests_25", "guests_500", 2299)).toBe(2050);
  });

  it("asks a size no longer sold for the price it had", () => {
    expect(due("free", "guests_100", 1749)).toBe(1749);
    expect(due("guests_50", "guests_250", 3750)).toBe(3750);
  });

  it("is nothing when the event already has the most room", () => {
    expect(due("guests_100", "guests_500", 5250)).toBeNull();
    expect(due("guests_500", "guests_250", 4499)).toBeNull();
  });
});
