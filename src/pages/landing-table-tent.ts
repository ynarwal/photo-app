import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml, qrSvg } from "../core/html";
import { sampleScene, sampleUrl, type SampleKind } from "../features/demo";
import { EVENT_NAME_MAX } from "../features/host-home";
import { LONG_NAME_CHARS } from "../features/print-kit";
import { ARROW_ICON } from "../icons";
import { PRINT } from "./landing-copy";

export function tableTentSection(isHost: boolean, kind: SampleKind = "wedding"): string {
  const scene = sampleScene(kind);
  const name = escapeHtml(scene.name);
  const link = sampleUrl(kind);
  return `<section class="print" data-demo="${clientScriptUrl("table-tent")}" style="--wrapper-cobalt: ${scene.fill}" aria-labelledby="print-title">
<div class="split">
<h2 id="print-title">${PRINT.title}</h2>
<div class="stage">
<label class="tent-field" hidden>Your event’s name <input type="text" maxlength="${EVENT_NAME_MAX}" placeholder="${name}" autocomplete="off" autocapitalize="words" enterkeyhint="next"></label>
<div class="tent-stand"><div class="tent" data-long-after="${LONG_NAME_CHARS}">
<div class="tent-qr">${qrSvg(link)}</div>
<div class="tent-text">
<h3>${name}</h3>
<p class="tent-when">${scene.date}</p>
<p class="tent-how">Scan to add your photos, no app needed</p>
<p class="tent-url"><span>Or type</span>${escapeHtml(link.replace(/^https?:\/\//, ""))}</p>
</div>
</div></div>
<a class="cta tent-create" href="${isHost ? "/host/new" : "/login"}">Create this event${ARROW_ICON}</a>
</div>
<p class="print-note">${PRINT.text}</p>
</div>
<p class="tent-news" role="status"></p>
</section>`;
}
