import { describe, expect, it } from "vitest";
import { parseTiers, priceView } from "../src/features/demo/client/_price-demo";
import { FREE_LIMIT, priceList } from "../src/features/plans/tiers";
import { landingPage } from "../src/pages/landing";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";
import { guestStops, sliderStops } from "../src/pages/landing-price";

const PRICE_LIST = priceList("usd");
const LIMITS = PRICE_LIST.map((tier) => tier.guests);
const TIERS = parseTiers(PRICE_LIST.map((tier) => ({ guests: tier.guests, price: tier.label, terms: "" })));

const viewAt = (guests: number) => priceView(guests, TIERS);

function pricing(): string {
  const page = landingPage(false);
  const start = page.indexOf('<section class="pricing"');
  return page.slice(start, page.indexOf("</section>", start));
}

describe("the price for a number of guests", () => {
  it("changes right after every tier's last guest", () => {
    PRICE_LIST.forEach((tier, i) => {
      expect(viewAt(tier.guests).tier.price, `${tier.guests} guests`).toBe(tier.label);
      const next = PRICE_LIST[i + 1];
      if (next) expect(viewAt(tier.guests + 1).tier.price, `${tier.guests + 1} guests`).toBe(next.label);
    });
    expect(viewAt(1).tier.price).toBe("Free");
  });

  it("says how long each event is kept, as PRODUCT.md has it", () => {
    const terms = [...pricing().matchAll(/<li data-guests="\d+" data-terms="([^"]+)"/g)].map((match) => match[1]);
    expect(terms).toEqual(["kept for 30 days", ...Array.from({ length: PRICE_LIST.length - 1 }, () => "once, kept for 90 days")]);
  });

  it("lets the guest past the free limit in, and holds their photos for the host", () => {
    expect(viewAt(FREE_LIMIT - 1)).toMatchObject({ isPastFree: false, heldGuests: 0, door: "Everyone sees every photo. Room for 1 more guest for free." });
    expect(viewAt(FREE_LIMIT)).toMatchObject({ isPastFree: false, heldGuests: 0, door: "That’s all 10 free guests, and one more is at the door." });
    expect(viewAt(FREE_LIMIT + 1)).toMatchObject({ isPastFree: true, heldGuests: 1, door: "Stay on free, and guest 11 still gets in. Their photos wait for you. Pay $2.49 once and everyone sees them." });
    expect(viewAt(30).door).toBe("Stay on free, and guests 11 to 30 still get in. Their photos wait for you. Pay $7.49 once and everyone sees them.");
  });

  it("speaks the count and the price together", () => {
    expect(viewAt(1).spoken).toBe("1 guest, free");
    expect(viewAt(26).spoken).toBe("26 guests, $7.49 once");
    expect(viewAt(51)).toMatchObject({ count: "50+", spoken: "over 50 guests, $22.99 once", heldGuests: 41 });
    expect(viewAt(50).count).toBe("50");
    expect(viewAt(51).door).toBe("Stay on free, and guests 11 and up still get in. Their photos wait for you. Pay $22.99 once and everyone sees them.");
  });

  it("refuses an empty price list", () => {
    expect(() => parseTiers([])).toThrow("The price list has no tiers");
  });
});

describe("the slider's stops", () => {
  it("includes both sides of every tier edge, in order, from 1 to the biggest tier", () => {
    const stops = guestStops(LIMITS);
    for (const limit of LIMITS) expect(stops).toContain(limit);
    for (const limit of LIMITS.slice(0, -1)) expect(stops).toContain(limit + 1);
    expect(stops).toEqual([...new Set(stops)].sort((a, b) => a - b));
    expect(stops[0]).toBe(1);
    expect(stops[stops.length - 1]).toBe(LIMITS[LIMITS.length - 1]);
    expect(stops.every(Number.isInteger)).toBe(true);
  });

  it("ends on the first guest past the last size with a limit, since the biggest has one price", () => {
    expect(sliderStops(LIMITS)).toEqual([...guestStops([10, 25, 50]), 51]);
  });

  it("is what the page's slider carries, starting at eight guests", () => {
    const [, max, value, stops] = /max="(\d+)" value="(\d+)" aria-valuetext="8 guests, free" data-stops="([\d,]+)"/.exec(pricing()) ?? [];
    const carried = (stops ?? "").split(",").map(Number);
    expect(carried).toEqual(sliderStops(LIMITS));
    expect(Number(max)).toBe(carried.length - 1);
    expect(carried[Number(value)]).toBe(8);
  });
});

describe("landing price section", () => {
  it("says what the script would say before the script loads", () => {
    expect(pricing()).toContain(`<p class="door-says" data-needs-script hidden>${viewAt(8).door}</p>`);
    expect(pricing()).toContain(`<b class="now-price">${viewAt(8).tier.price}</b><span class="now-terms">kept for 30 days</span>`);
    expect(pricing().match(/ data-in>/g)).toHaveLength(8);
    expect(pricing().match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("leaves the plan limits, features, packs and gifts to the pricing page", () => {
    for (const gone of ["price-over", "price-features", "price-note", "price-more", "price-pack", "/gift", "/host/packs"]) expect(pricing()).not.toContain(gone);
    expect(pricing()).toContain('<a class="price-all" href="/pricing">');
  });

  it("names the people who are just looking", () => {
    expect(pricing()).toContain("Auntie Jo, Pam and the DJ are just looking. They don’t count.");
  });

  it("draws one print for each free guest, then the held ones, and shows them all without scripts", () => {
    const guests = [...pricing().matchAll(/<li( class="held")? data-guest="(\d+)"/g)].map((match) => [Number(match[2]), match[1] !== undefined]);
    expect(guests).toHaveLength(FREE_LIMIT + 2);
    for (const [guest, isHeld] of guests) expect(isHeld, `guest ${guest}`).toBe(Number(guest) > FREE_LIMIT);
    expect(LANDING_DEMO_CSS).toContain(".landing :is([data-scripted] .doorway li, .doorway li:last-child):not([data-in]) { opacity: 0; transform: scale(0.88); }");
    expect(pricing()).not.toContain("data-scripted");
  });

  it("marks the chosen tier with a live dot and sets the price in Numeric at 54px", () => {
    expect(LANDING_DEMO_CSS).toMatch(/\.landing \.price-list \.title::before \{[^}]*background: var\(--live\); opacity: 0;/);
    expect(LANDING_DEMO_CSS).toContain(".landing .price-list [aria-current] .title::before { opacity: 1; transform: none; }");
    expect(LANDING_DEMO_CSS).toContain("font: 500 clamp(36px, 12vw, 54px)/1.1 var(--mono); font-variant-numeric: tabular-nums;");
  });
});
