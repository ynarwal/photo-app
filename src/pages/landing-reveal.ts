import { clientScriptUrl } from "../core/client-scripts";
import { eveningSky, photoBack, type LandingSample } from "../features/demo";
import { PLUS_ICON } from "../icons";
import { REVEAL } from "./landing-copy";
import { demoHeading, eventScreen, say } from "./landing-demo";

const OWN_PHOTO_COUNT = 3;
const HOUR = 60;
const REVEAL_AT = 21 * HOUR;
const OTHERS_ADDED_AT = [15.5, 16, 16.75, 17.5, 18.25, 19, 19.5, 20, 20.5].map((hour) => hour * HOUR);
const CLOCK = { from: 15 * HOUR, to: 33 * HOUR, start: 18 * HOUR, step: 15 };

function pile(sample: LandingSample): string {
  const others = OTHERS_ADDED_AT.slice(0, sample.photos.length - OWN_PHOTO_COUNT);
  const faceDown = others.filter((minutes) => minutes <= CLOCK.start).length;
  const prints = OTHERS_ADDED_AT.map((_, i) => `<span class="photo-back${i < faceDown ? " in" : ""}" style="--i: ${i}">${photoBack()}</span>`);
  return `<div class="pile" aria-hidden="true" style="--prints: ${others.length}">${prints.join("")}<p>${faceDown} face down until 9:00 pm</p></div>`;
}

function addedAt(place: number): string {
  const minutes = OTHERS_ADDED_AT[place - OWN_PHOTO_COUNT];
  return minutes === undefined ? "" : ` data-added-at="${minutes}"`;
}

export function revealSection(sample: LandingSample): string {
  const notice = `<div class="notice"><p class="notice-lead">Everyone’s photos appear today at 9:00 pm.</p><p class="notice-detail">You’ll see your own here until then.</p></div>`;
  const revealPoint = (REVEAL_AT - CLOCK.from) / (CLOCK.to - CLOCK.from);
  return `<section class="reveal demo" aria-labelledby="reveal-title" data-nearby-script="${clientScriptUrl("reveal-demo")}">
${demoHeading({ name: "reveal", title: REVEAL.title, lede: `${REVEAL.text} ${say(sample, "lede-reveal")}`, isPaid: REVEAL.paid })}
<div class="tray evening">${eveningSky(CLOCK.start)}
<div class="clock" data-needs-script hidden style="--reveal-point: ${revealPoint}">
<p class="clock-now" aria-hidden="true"><span class="clock-time">6:00 pm</span><span class="clock-day">In the evening</span></p>
<label class="clock-label" for="reveal-clock">Drag the clock</label>
<input type="range" id="reveal-clock" class="slider" min="${CLOCK.from}" max="${CLOCK.to}" step="${CLOCK.step}" value="${CLOCK.start}" aria-valuetext="6:00 pm, in the evening" data-reveal-at="${REVEAL_AT}" autocomplete="off">
<p class="clock-mark"><span><b class="clock-reveal">9:00 pm</b>, the hour you picked</span></p>
</div>
<noscript><p class="clock">Until 9 pm, the hour you picked, this guest sees only their own photos. Then everyone’s appear together.</p></noscript>
${pile(sample)}
<figure class="guest-phone" aria-hidden="true"><figcaption>A guest’s phone</figcaption><div class="device"><div class="screen"><div class="frame">${eventScreen(sample, { count: `<span class="counter">${String(OWN_PHOTO_COUNT).padStart(3, "0")}</span>`, notice, tileAttributes: addedAt })}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div></div></div></div></figure>
<p class="demo-news" role="status"></p>
</div>
</section>`;
}
