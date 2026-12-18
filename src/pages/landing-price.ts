import { clientScriptUrl } from "../core/client-scripts";
import { DAY_MS, EVENT_LIFETIME_MS } from "../core/event";
import { SAMPLES } from "../features/demo";
import { PRICE_LIST } from "../features/plans";
import { PRICING_FEATURES, PRICING_NOTE, PRICING_OVER, PRICING_TEXT, PRICING_TITLE } from "./landing-copy";

const FREE_TERMS = `kept for ${EVENT_LIFETIME_MS / DAY_MS} days`;
const PAID_TERMS = "once, kept for a year";
const START_GUESTS = 8;
const STOPS_PER_WIDE_TIER = 5;
const NARROW_TIER = 20;
const FREE_GUESTS = ["Priya", "Sam", "Jordan", "Rose", "Leo", "Ana", "Dev", "Kira", "Tomás", "Bea"];
const LOOKERS = ["Auntie Jo", "Pam", "the DJ"];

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

function doorway(): string {
  const photos = SAMPLES.wedding.photos;
  const photo = (i: number) => `<img src="/e/demo/photos/${photos[i % photos.length]?.id}/thumb" alt="" loading="lazy">`;
  const guests = FREE_GUESTS.map((name, i) => `<li data-guest="${i + 1}"${i < START_GUESTS ? " data-in" : ""}>${photo(i)}<span>${name}</span></li>`);
  const held = FREE_GUESTS.length + 1;
  return `<ol class="doorway" aria-hidden="true">${guests.join("")}<li class="held" data-guest="${held}">${photo(held - 1)}<span class="held-tag">Held</span></li><li class="held" data-guest="${held + 1}"><b class="more-held">+1</b><span class="held-tag">Held</span></li></ol>`;
}

export function pricingSection(): string {
  const stops = guestStops(PRICE_LIST.map((tier) => tier.guests));
  const prices = PRICE_LIST.map((tier, i) => `<li data-guests="${tier.guests}" data-terms="${i === 0 ? FREE_TERMS : PAID_TERMS}"${i === 0 ? ' aria-current="true"' : ""}><span class="title">Up to ${tier.guests} guests</span><span class="price">${tier.label}</span></li>`).join("");
  const faces = LOOKERS.map((name) => `<i>${name.replace("the ", "").charAt(0)}</i>`).join("");
  return `<section class="pricing" aria-labelledby="pricing-title" data-nearby-script="${clientScriptUrl("price-demo")}">
<h2 id="pricing-title">${PRICING_TITLE}</h2>
<p>${PRICING_TEXT}</p>
<div class="price-demo">
<div class="tray">
<div data-needs-script hidden>
<label class="slider-label" for="price-guests">Drag to your number of guests</label>
<input type="range" id="price-guests" class="slider" min="0" max="${stops.length - 1}" value="${stops.indexOf(START_GUESTS)}" aria-valuetext="${START_GUESTS} guests, free" data-stops="${stops.join(",")}" autocomplete="off">
<p class="price-now" aria-hidden="true"><span><b class="now-guests">${START_GUESTS}</b>guests add photos</span><span><b class="now-price">${PRICE_LIST[0]?.label}</b><span class="now-terms">${FREE_TERMS}</span></span></p>
</div>
${doorway()}
<p class="door-says" data-needs-script hidden>Everyone sees every photo. Room for 2 more guests for free.</p>
<p class="lookers"><span aria-hidden="true">${faces}</span>Auntie Jo, Pam and the DJ are just looking. They don’t count.</p>
<p class="demo-news" role="status"></p>
</div>
<div>
<ul class="price-list">${prices}</ul>
<p class="price-over">${PRICING_OVER}</p>
</div>
</div>
<p class="price-features">${PRICING_FEATURES}</p>
<p class="price-note">${PRICING_NOTE}</p>
</section>`;
}
