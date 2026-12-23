import { SHARE_ORIGIN, qrSvg } from "../core/html";
import type { LandingSample } from "../features/demo";
import { DOWNLOAD_ICON } from "../icons";
import { GUESTBOOK, HOW, ORIGINALS, STEP_TEXTS } from "./landing-copy";
import { demoHeading, samplePhoto, say } from "./landing-demo";

const VOICE_BARS = [6, 12, 20, 14, 26, 18, 30, 22, 12, 24, 32, 20, 28, 16, 10, 22, 30, 18, 26, 12, 20, 8, 14, 6];
const BAR_GAP = 6;
const WAVE_HEIGHT = 32;

function wave(): string {
  const bars = VOICE_BARS.map((height, i) => `M${i * BAR_GAP + 2} ${(WAVE_HEIGHT - height) / 2 + 1}v${height - 2}`);
  return `<svg class="wave" viewBox="0 0 ${VOICE_BARS.length * BAR_GAP} ${WAVE_HEIGHT}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="${bars.join("")}"/></svg>`;
}

export function howSection(sample: LandingSample): string {
  const band = say(sample, "name", "div", "mini-band");
  const grid = (places: number[]) => `<div class="mini-grid">${places.map((place) => samplePhoto(sample, `${place}/thumb`)).join("")}</div>`;
  const screens = [
    `${band}<div class="mini-share"><div class="mini-qr" data-code>${qrSvg(`${SHARE_ORIGIN}${sample.demo}`)}</div><div class="mini-btn">Copy link</div></div>`,
    `${band}${grid([1, 2, 3, 4, 5, 6])}<div class="mini-dim"></div><div class="mini-sheet"><div class="mini-option">Photo library</div><div class="mini-option">Take photo</div></div>
<div class="mini-shutter"></div>`,
    `${band}${grid([0, 1, 2, 3, 4, 5, 6])}`,
  ];
  const steps = STEP_TEXTS.map((text, i) => `<li><figure class="mini" role="img" aria-label="${text}">${screens[i]}</figure><p class="step-text" aria-hidden="true">${text}</p></li>`).join("");
  return `<section class="how demo" aria-labelledby="how-title">
${demoHeading({ name: "how", title: HOW.title, lede: say(sample, "lede-how") })}
<ol class="steps tray">${steps}</ol>
</section>`;
}

export function guestbookSection(sample: LandingSample): string {
  const note = (i: number) => `<blockquote class="entry">${say(sample, `note-${i}`, "p")}<footer>${say(sample, `note-${i}-guest`)}</footer></blockquote>`;
  return `<section class="guestbook demo" aria-labelledby="guestbook-title">
${demoHeading({ name: "guestbook", title: GUESTBOOK.title, lede: say(sample, "lede-guestbook"), isPaid: GUESTBOOK.paid })}
<figure class="entries tray" role="img" aria-label="Guestbook: notes and voice messages from guests">${note(0)}<div class="entry voice">${wave()}<footer>${say(sample, "voice")}<span class="voice-time">0:24</span></footer></div>${note(1)}</figure>
</section>`;
}

export function originalsSection(sample: LandingSample): string {
  return `<section class="originals demo" aria-labelledby="originals-title">
${demoHeading({ name: "originals", title: ORIGINALS.title, lede: say(sample, "lede-originals") })}
<div class="tray"><figure class="viewer" role="img" aria-label="A guest’s photo, shown whole, with a full-size download">${samplePhoto(sample, "0/display")}<div class="viewer-bar">${say(sample, "sender", "b")}${DOWNLOAD_ICON}</div></figure></div>
</section>`;
}
