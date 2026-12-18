import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml, photoCount, qrSvg } from "../core/html";
import { sampleScene, sampleUrl, type SampleKind } from "../features/demo";
import { PAID_MARK, SLIDESHOW } from "./landing-copy";

export function bigScreenSection(kind: SampleKind = "wedding"): string {
  const scene = sampleScene(kind);
  const onScreen = scene.toSend.at(-1);
  const choices = scene.toSend
    .map((id, i) => `<button type="button" aria-label="Send photo ${i + 1} of ${scene.toSend.length}" aria-current="${id === onScreen}"><img src="${scene.photos}/${id}/thumb" alt="" loading="lazy"></button>`)
    .join("");
  return `<section class="screen-show" data-demo="${clientScriptUrl("big-screen")}" style="--wrapper-cobalt: ${scene.fill}" aria-labelledby="screen-show-title">
<div class="split">
<h2 id="screen-show-title">${SLIDESHOW.title}</h2>
<div class="stage"><div class="venue">
<a class="slide-frame" href="${scene.page}" aria-label="Open the sample event">
<div class="slides"><img src="${scene.photos}/${onScreen}/display" alt="" loading="lazy"></div>
<div class="slide-foot">
<span class="slide-credit">${escapeHtml(scene.sender)}</span>
<div class="slide-corner"><div class="slide-qr">${qrSvg(sampleUrl(kind))}</div><div><div class="slide-title"><b>${escapeHtml(scene.name)}</b><span class="slide-count" role="img" aria-label="${photoCount(scene.photoCount)}">${String(scene.photoCount).padStart(3, "0")}</span></div><p class="slide-hint">Scan to add your photos</p></div></div>
</div>
</a>
<div class="sender" inert>
<div class="sender-phone"><div class="sender-screen"><p class="sender-title">Tap a photo to send it</p><div class="sender-photos">${choices}</div><p class="sender-name">${escapeHtml(scene.sender)}’s phone</p></div></div>
</div>
</div></div>
<p class="slide-note"><span class="paid-mark">${PAID_MARK}</span>${SLIDESHOW.text}</p>
</div>
<p class="screen-news" role="status"></p>
</section>`;
}
