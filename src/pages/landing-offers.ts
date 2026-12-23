import { clientScriptUrl } from "../core/client-scripts";
import type { LandingSample } from "../features/demo";
import { eventFan } from "./event-fan";
import { GIFTING, SEVERAL } from "./landing-copy";
import { samplePhotosIn, say } from "./landing-demo";
import { present } from "./present";

export function giftSection(sample: LandingSample): string {
  const box = present({ shots: samplePhotosIn(sample, "present"), from: say(sample, "gift-from"), title: say(sample, "gift-title"), note: say(sample, "gift-note") });
  return `<section class="gifting offer-show" aria-labelledby="gifting-title" data-nearby-script="${clientScriptUrl("present-demo")}">
<div class="offer-words"><h2 id="gifting-title">${GIFTING.title}</h2><p>${GIFTING.text}</p><a class="offer-act" href="/gift">${GIFTING.link}</a></div>
${box}
</section>`;
}

export function severalEventsSection(): string {
  return `<section class="several offer-show flip" aria-labelledby="several-title">
<div class="offer-words"><h2 id="several-title">${SEVERAL.title}</h2><p>${SEVERAL.text}</p><a class="offer-act" href="/organisers">${SEVERAL.link}</a></div>
${eventFan()}
</section>`;
}
