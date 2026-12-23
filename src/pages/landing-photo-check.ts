import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml } from "../core/html";
import { STATUE_SYMBOL, photoToCheck, statue, type LandingSample } from "../features/demo";
import { FLAG_LABELS } from "../features/ai-check";
import { CLOCK_ICON } from "../icons";
import { PHOTO_CHECK } from "./landing-copy";
import { crowd } from "./landing-crowd";
import { demoHeading, say } from "./landing-demo";

export function photoCheckSection(sample: LandingSample): string {
  const { src, guest } = photoToCheck(sample);
  const sender = `<span class="check-sender">${escapeHtml(guest)}</span>`;
  return `<section class="photo-check demo" data-statue="waiting" data-on-screen="photo" data-nearby-script="${clientScriptUrl("photo-check-demo")}" aria-labelledby="photo-check-title">
${demoHeading({ name: "photo-check", title: PHOTO_CHECK.title, lede: say(sample, "lede-photo-check"), isPaid: PHOTO_CHECK.paid })}
${STATUE_SYMBOL}
<div class="tray">
<figure class="check-guest"><figcaption><b>${sender}’s phone</b><span><span data-needs-script hidden>Tap one to send it</span><noscript><span>One waits for you</span></noscript></span></figcaption>
<div class="device"><div class="check-phone check-send" inert>
<button type="button" class="send-photo" aria-label="Send a photo from the party"><img src="${src}/thumb" alt="" loading="lazy"></button>
<button type="button" class="send-statue" aria-label="Send a photo of a marble statue">${statue("cropped")}<small class="check-clock">${CLOCK_ICON}</small></button>
</div></div></figure>
<figure class="check-venue"><figcaption><b>The big screen</b></figcaption>
<div class="check-slide"><img src="${src}/display" alt="" loading="lazy">${statue("whole")}</div>${crowd(11)}</figure>
<figure class="check-host"><figcaption><b>Your phone</b><span>Only you see this</span></figcaption>
<div class="device"><div class="check-phone" inert>
<div class="check-waiting"><p class="check-title">To review (1)</p>
<div class="check-row">${statue("cropped")}<p>${sender}<small>${FLAG_LABELS.nudity}</small></p></div>
<button type="button" class="secondary">Approve</button><button type="button" class="danger">Delete</button></div>
<div class="check-done" tabindex="-1"><p class="check-title check-none">Nothing to review</p><p class="check-title check-decided">All done</p><p class="check-approved">Approved. He’s on the big screen.</p><p class="check-deleted">Deleted. The room won’t see it.</p></div>
</div></div></figure>
<p class="demo-news" role="status"></p>
</div>
</section>`;
}
