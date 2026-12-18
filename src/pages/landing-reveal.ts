import { clientScriptUrl } from "../core/client-scripts";
import { SAMPLES } from "../features/demo";
import { PLUS_ICON } from "../icons";
import { REVEAL } from "./landing-copy";
import { demoHeading, eventScreen, photoTile } from "./landing-demo";

const OWN_PHOTO_COUNT = 3;
const HOUR = 60;
const REVEAL_AT = 21 * HOUR;
const OTHERS_ADDED_AT = [15.5, 16, 16.75, 17.5, 18.25, 19, 19.5, 20, 20.5].map((hour) => hour * HOUR);
const CLOCK = { from: 15 * HOUR, to: 33 * HOUR, start: 18 * HOUR, step: 15 };

export function revealSection(): string {
  const photos = SAMPLES.wedding.photos;
  const own = photos.slice(0, OWN_PHOTO_COUNT).map((photo) => photoTile(photo));
  const others = OTHERS_ADDED_AT.flatMap((addedAt, i) => {
    const photo = photos[OWN_PHOTO_COUNT + i];
    return photo ? photoTile(photo, ` data-added-at="${addedAt}"`) : [];
  });
  const notice = `<div class="notice"><p class="notice-lead">Everyone’s photos appear today at 9:00 pm.</p><p class="notice-detail">You’ll see your own here until then.</p></div>`;
  const revealPoint = (REVEAL_AT - CLOCK.from) / (CLOCK.to - CLOCK.from);
  return `<section class="reveal demo" aria-labelledby="reveal-title" data-nearby-script="${clientScriptUrl("reveal-demo")}">
${demoHeading({ name: "reveal", title: REVEAL.title, lede: REVEAL.text, isPaid: REVEAL.paid })}
<div class="tray">
<figure class="guest-phone" aria-hidden="true"><figcaption>A guest’s phone</figcaption><div class="device"><div class="screen"><div class="frame">${eventScreen({ count: OWN_PHOTO_COUNT, photos: own.join("") + others.join(""), notice })}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div></div></div></div></figure>
<div class="clock" data-needs-script hidden style="--reveal-point: ${revealPoint}">
<p class="clock-now" aria-hidden="true"><span class="clock-time">6:00 pm</span><span class="clock-day">In the evening</span></p>
<label class="clock-label" for="reveal-clock">Drag the clock</label>
<input type="range" id="reveal-clock" class="slider" min="${CLOCK.from}" max="${CLOCK.to}" step="${CLOCK.step}" value="${CLOCK.start}" aria-valuetext="6:00 pm, in the evening" data-reveal-at="${REVEAL_AT}" autocomplete="off">
<p class="clock-mark"><span><b class="clock-reveal">9:00 pm</b>, the hour you picked</span></p>
</div>
<noscript><p class="clock">Until 9 pm, the hour you picked, this guest sees only their own photos. Then everyone’s appear together.</p></noscript>
<p class="demo-news" role="status"></p>
</div>
</section>`;
}
