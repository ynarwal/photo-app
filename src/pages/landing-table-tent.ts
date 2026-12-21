import { clientScriptUrl } from "../core/client-scripts";
import { SHARE_ORIGIN, escapeHtml, qrSvg } from "../core/html";
import type { LandingSample } from "../features/demo";
import { EVENT_NAME_MAX } from "../features/host-home";
import { LONG_NAME_CHARS } from "../features/print-kit";
import { ARROW_ICON } from "../icons";
import { PRINT } from "./landing-copy";
import { demoHeading, say } from "./landing-demo";
import { CREATE_SIGN_IN } from "./signin-sheet";

export function tableTentSection(isHost: boolean, sample: LandingSample): string {
  const name = escapeHtml(sample.name);
  return `<section class="print demo" data-nearby-script="${clientScriptUrl("table-tent")}" aria-labelledby="print-title">
${demoHeading({ name: "print", title: PRINT.title, lede: say(sample, "lede-print") })}
<div class="tray">
<label class="tent-field" hidden>Your event’s name <input type="text" maxlength="${EVENT_NAME_MAX}" placeholder="${name}" autocomplete="off" autocapitalize="words" enterkeyhint="next"></label>
<div class="tent-stand"><div class="tent" data-long-after="${LONG_NAME_CHARS}">
<div class="tent-qr" data-code>${qrSvg(`${SHARE_ORIGIN}${sample.demo}`)}</div>
<div class="tent-text">
<h3>${name}</h3>
${say(sample, "date", "p", "tent-when")}
<p class="tent-how">Scan to add your photos, no app needed</p>
<p class="tent-url"><span>Or type</span>${say(sample, "link", "b")}</p>
</div>
</div></div>
<a class="cta tent-create" href="${isHost ? "/host/new" : CREATE_SIGN_IN}">Create this event${ARROW_ICON}</a>
</div>
<p class="demo-news" role="status"></p>
</section>`;
}
