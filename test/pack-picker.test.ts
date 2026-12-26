import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { movedBy, reachedDiscount, sliderText } from "../src/features/plans/client/_pack-picker";
import { PACK_COUNTS, PACK_DISCOUNTS, percentOff } from "../src/features/plans/packs";
import { PACKS_CSS } from "../src/features/plans/packs-styles";
import { PAID_TIERS } from "../src/features/plans/tiers";

describe("the pack picker", () => {
  it("steps one count at a time and stops at both ends", () => {
    expect([movedBy(2, 1, 11), movedBy(2, -1, 11)]).toEqual([3, 1]);
    expect([movedBy(0, -1, 11), movedBy(11, 1, 11)]).toEqual([0, 11]);
  });

  it("marks the discount the server gives for every count", () => {
    for (const events of PACK_COUNTS) expect(reachedDiscount(events, [...PACK_DISCOUNTS])?.percent, String(events)).toBe(percentOff(events));
    expect(reachedDiscount(2, [...PACK_DISCOUNTS])).toBeUndefined();
  });

  it("reads the count and its discount aloud, not the slider's position", () => {
    expect(sliderText(15, 45)).toBe("15 events, 45% off");
  });

  it("shows the price of whichever count and size is checked, with no script", () => {
    for (const events of PACK_COUNTS) expect(PACKS_CSS).toContain(`.picker:has(input[name="events"][value="${events}"]:checked) .count.of-${events}`);
    for (const { plan } of PAID_TIERS) expect(PACKS_CSS).toContain(`.picker:has(input[name="tier"][value="${plan}"]:checked) .quote.of-${plan}`);
    expect(PACKS_CSS).toContain(".picker .count, .picker .quote { display: none; }");
  });

  it("serves the slider's controls disabled, so a tap before its script loads isn't lost", async () => {
    const page = await (await exports.default.fetch("https://example.com/organisers")).text();
    const slider = page.match(/<div class="count-slider">[\s\S]*?<fieldset class="counts">/)?.[0] ?? "";
    const controls = [...slider.matchAll(/<(button|input)\b[^>]*>/g)].map(([tag]) => tag);
    expect(controls).toHaveLength(2 + 1 + PACK_DISCOUNTS.length);
    for (const control of controls) expect(control).toMatch(/\sdisabled[\s>=]/);
  });
});
