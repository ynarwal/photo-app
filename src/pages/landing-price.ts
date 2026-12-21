import { clientScriptUrl } from "../core/client-scripts";
import { DAY_MS, EVENT_LIFETIME_MS } from "../core/event";
import { SAMPLES, type LandingSample } from "../features/demo";
import { priceList, type Currency } from "../features/plans";
import { PRICING_ALL_LINK, PRICING_FEATURES, PRICING_GIFT_LINK, PRICING_GIFT_TITLE, PRICING_MORE, PRICING_NOTE, PRICING_OVER, PRICING_PACK_LINK, PRICING_PACK_TITLE, PRICING_TEXT, PRICING_TITLE } from "./landing-copy";
import { demoHeading, samplePhoto, say } from "./landing-demo";

const FREE_TERMS = `kept for ${EVENT_LIFETIME_MS / DAY_MS} days`;
const PAID_TERMS = "once, kept for a year";
const START_GUESTS = 8;
const STOPS_PER_WIDE_TIER = 5;
const NARROW_TIER = 20;

// The guest counts the slider stops at: every guest in the small tiers, round numbers in the wide ones,
// and always the first and last guest of each tier.
export function guestStops(limits: number[]): number[] {
  return limits.flatMap((limit, i) => {
    const below = limits[i - 1] ?? 0;
    const span = limit - below;
    const step = span <= NARROW_TIER ? 1 : span / STOPS_PER_WIDE_TIER;
    const stops = Array.from({ length: span / step }, (_, n) => below + step * (n + 1));
    return step === 1 ? stops : [below + 1, ...stops];
  });
}

function doorway(sample: LandingSample): string {
  const photo = (i: number) => samplePhoto(sample, `${i}/thumb`);
  const { firstTen } = SAMPLES[sample.kind];
  const guests = firstTen.map((_, i) => `<li data-guest="${i + 1}"${i < START_GUESTS ? " data-in" : ""}>${photo(i)}${say(sample, `guest-${i}`)}</li>`);
  const held = firstTen.length + 1;
  return `<ol class="doorway" aria-hidden="true">${guests.join("")}<li class="held" data-guest="${held}">${photo(held - 1)}<span class="held-tag">Held</span></li><li class="held" data-guest="${held + 1}"><b class="more-held">+1</b><span class="held-tag">Held</span></li></ol>`;
}

export function packsHref(isHost: boolean): string {
  return isHost ? "/host/packs" : "/login?next=/host/packs";
}

export function pricingSection(isHost: boolean, sample: LandingSample, currency: Currency): string {
  const tiers = priceList(currency);
  const stops = guestStops(tiers.map((tier) => tier.guests));
  const prices = tiers.map((tier, i) => `<li data-guests="${tier.guests}" data-terms="${i === 0 ? FREE_TERMS : PAID_TERMS}"${i === 0 ? ' aria-current="true"' : ""}><span class="title">Up to ${tier.guests} guests</span><span class="price">${tier.label}</span></li>`).join("");
  const faces = [0, 1, 2].map((i) => say(sample, `looker-${i}`, "i")).join("");
  return `<section class="pricing" aria-labelledby="pricing-title" data-nearby-script="${clientScriptUrl("price-demo")}">
${demoHeading({ name: "pricing", title: PRICING_TITLE, lede: PRICING_TEXT })}
<div class="price-demo">
<div class="tray">
<div data-needs-script hidden>
<label class="slider-label" for="price-guests">Drag to your number of guests</label>
<input type="range" id="price-guests" class="slider" min="0" max="${stops.length - 1}" value="${stops.indexOf(START_GUESTS)}" aria-valuetext="${START_GUESTS} guests, free" data-stops="${stops.join(",")}" autocomplete="off">
<p class="price-now" aria-hidden="true"><span><b class="now-guests">${START_GUESTS}</b>guests add photos</span><span><b class="now-price">${tiers[0]?.label}</b><span class="now-terms">${FREE_TERMS}</span></span></p>
</div>
${doorway(sample)}
<p class="door-says" data-needs-script hidden>Everyone sees every photo. Room for 2 more guests for free.</p>
<p class="lookers"><span aria-hidden="true">${faces}</span>${say(sample, "lookers")}</p>
<p class="demo-news" role="status"></p>
</div>
<div>
<ul class="price-list">${prices}</ul>
<div class="price-pack"><h3>${PRICING_PACK_TITLE}</h3><a href="${packsHref(isHost)}">${PRICING_PACK_LINK}</a></div>
<div class="price-pack"><h3>${PRICING_GIFT_TITLE}</h3><a href="/gift">${PRICING_GIFT_LINK}</a></div>
<details class="price-more"><summary>${PRICING_MORE}</summary><p class="price-features">${PRICING_FEATURES}</p><p class="price-over">${PRICING_OVER}</p><p class="price-note">${PRICING_NOTE}</p></details>
<a class="price-all" href="/pricing">${PRICING_ALL_LINK}</a>
</div>
</div>
</section>`;
}
