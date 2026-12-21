import { clientScriptUrl } from "../core/client-scripts";
import { SHARE_ORIGIN, photoCount, qrSvg } from "../core/html";
import { dealToScreen, type LandingSample } from "../features/demo";
import { SLIDESHOW } from "./landing-copy";
import { demoHeading, say } from "./landing-demo";

export function bigScreenSection(sample: LandingSample): string {
  const { toSend, photoCount: count } = dealToScreen(sample);
  const onScreen = toSend.at(-1);
  const choices = toSend
    .map((photo, i) => `<button type="button" aria-label="Send photo ${i + 1} of ${toSend.length}" aria-current="${photo === onScreen}"><img src="${photo}/thumb" alt="" loading="lazy"></button>`)
    .join("");
  return `<section class="screen-show demo" data-nearby-script="${clientScriptUrl("big-screen")}" aria-labelledby="screen-show-title">
${demoHeading({ name: "screen-show", title: SLIDESHOW.title, lede: say(sample, "lede-screen-show"), isPaid: SLIDESHOW.paid })}
<div class="stage"><div class="venue">
<a class="slide-frame" href="${sample.demo}" aria-label="Open the sample event">
<div class="slides"><img src="${onScreen}/display" alt="" loading="lazy"></div>
<div class="slide-foot">
${say(sample, "sender", "span", "slide-credit")}
<div class="slide-corner"><div class="slide-qr" data-code>${qrSvg(`${SHARE_ORIGIN}${sample.demo}`)}</div><div><div class="slide-title">${say(sample, "name", "b")}<span class="slide-count" role="img" aria-label="${photoCount(count)}">${String(count).padStart(3, "0")}</span></div><p class="slide-hint">Scan to add your photos</p></div></div>
</div>
</a>
<div class="sender" inert>
<div class="sender-phone"><div class="sender-screen"><p class="sender-title">Tap one to send it</p><div class="sender-photos">${choices}</div>${say(sample, "sender-phone", "p", "sender-name")}</div></div>
</div>
</div></div>
<p class="demo-news" role="status"></p>
</section>`;
}
