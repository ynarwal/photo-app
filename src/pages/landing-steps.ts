import { clientScriptUrl } from "../core/client-scripts";
import { LANDING_SPOTS, isInSample, type LandingSample } from "../features/demo";
import { CHECK_ICON, PLUS_ICON } from "../icons";
import { HOW, STEP_TEXTS } from "./landing-copy";
import { demoHeading, sampleCode, samplePhoto, samplePhotosIn, say, scene } from "./landing-demo";
import { tableSign } from "./table-sign";

type Stage = "scan" | "name" | "page" | "pick" | "sent";

function stage(name: Stage, body: string): string {
  return `<div class="stage-${name}" data-stage="${name}" tabindex="-1">${body}</div>`;
}

function phone(screen: string, attributes: string): string {
  return `<div class="steps-phone"${attributes}><div class="device"><div class="screen">${screen}</div></div></div>`;
}

function guestPhone(sample: LandingSample, sign: string): string {
  const event = say(sample, "name", "b", "evt");
  const library = LANDING_SPOTS.wedding.library.map((_, i) => `<button type="button" data-place="library.${i}" aria-label="Send photo ${i + 1}"${isInSample(sample, `library.${i}`) ? "" : " hidden"}>${samplePhoto(sample, `library.${i}/thumb`)}</button>`);
  const stages = [
    stage("scan", `<div class="seen" aria-hidden="true">${scene("table")}${sign}</div><button type="button" data-to="name">Open the event</button>`),
    stage("name", `${event}<p>What’s your name?</p><div class="ask-field">${say(sample, "visitor", "span", "typed")}</div><button type="button" data-to="page">Continue</button>`),
    stage("page", `${event}<div class="cells">${samplePhotosIn(sample, "wall")}</div><button type="button" class="step-add" data-to="pick" aria-label="Add photos">${PLUS_ICON}</button>`),
    stage("pick", `<p>Pick a photo</p><div class="cells">${library.join("")}</div>`),
    stage("sent", `<span class="tick">${CHECK_ICON}</span><p>It’s in</p><button type="button" data-to="pick">Add another</button>`),
  ];
  return phone(stages.join(""), " inert");
}

export function howSection(sample: LandingSample): string {
  const name = say(sample, "name", "b");
  const sign = tableSign(name, sampleCode(sample));
  const signInView = tableSign(name, sampleCode(sample), `<i class="corners"></i>`);
  const everyone = `<div class="stage-page">${say(sample, "name", "b", "evt")}<p class="wall-count"><i></i>${say(sample, "wall-count", "span", "wall-number")} photos</p><div class="cells wall">${samplePhotosIn(sample, "wall")}</div></div>`;
  const pictures = [
    `<div class="pic" aria-hidden="true">${scene("table")}${sign}</div>`,
    `<div class="pic">${scene("party")}${guestPhone(sample, signInView)}</div>`,
    `<div class="pic" aria-hidden="true">${scene("confetti")}${phone(everyone, "")}</div>`,
  ];
  const steps = STEP_TEXTS.map((text, i) => `<li>${pictures[i]}<p class="step-text">${text}</p></li>`).join("");
  return `<section class="how demo" aria-labelledby="how-title" data-at="scan" data-nearby-script="${clientScriptUrl("steps-demo")}">
${demoHeading({ name: "how", title: HOW.title, lede: say(sample, "lede-how") })}
<ol class="steps">${steps}</ol>
<p class="demo-news" role="status"></p>
</section>`;
}
