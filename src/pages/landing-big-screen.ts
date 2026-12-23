import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml, photoCount } from "../core/html";
import { LANDING_SPOTS, dealToScreen, isInSample, type LandingSample } from "../features/demo";
import { SLIDESHOW } from "./landing-copy";
import { crowd } from "./landing-crowd";
import { counted, demoHeading, sampleCode, samplePhoto, say } from "./landing-demo";

function choice(sample: LandingSample, place: string, i: number): string {
  return `<button type="button" data-place="${place}" aria-label="Send photo ${i + 1}" aria-current="${i === 0}"${isInSample(sample, place) ? "" : " hidden"}>${samplePhoto(sample, `${place}/thumb`)}</button>`;
}

export function bigScreenSection(sample: LandingSample): string {
  const { toSend, photoCount: count } = dealToScreen(sample);
  const choices = LANDING_SPOTS.wedding.screen.map((_, i) => choice(sample, `screen.${i}`, i));
  return `<section class="screen-show demo" data-nearby-script="${clientScriptUrl("big-screen")}" aria-labelledby="screen-show-title">
${demoHeading({ name: "screen-show", title: SLIDESHOW.title, lede: say(sample, "lede-screen-show"), isPaid: SLIDESHOW.paid })}
<div class="stage"><div class="glow">${samplePhoto(sample, "screen.0/thumb")}</div><div class="venue">
<a class="slide-frame" href="${sample.demo}" aria-label="Open the sample event">
<div class="slides">${samplePhoto(sample, "screen.0/display")}</div>
<div class="slide-foot">
<span class="slide-credit">${escapeHtml(toSend[0]?.guest ?? "")}</span>
<div class="slide-corner"><div class="slide-qr" data-code>${sampleCode(sample)}</div><div><div class="slide-title">${say(sample, "name", "b")}<span class="slide-count" role="img" aria-label="${photoCount(count)}">${counted(count)}</span></div><p class="slide-hint">Scan to add your photos</p></div></div>
</div>
</a>
${crowd(15)}
<div class="sender" inert>
<div class="sender-phone"><div class="sender-screen"><p class="sender-title">Tap one to send it</p><div class="sender-photos">${choices.join("")}</div></div></div>
</div>
</div></div>
<p class="demo-news" role="status"></p>
</section>`;
}
