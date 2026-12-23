import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml } from "../core/html";
import { photoAt, type LandingSample } from "../features/demo";
import { DOWNLOAD_ICON } from "../icons";
import { GUESTBOOK, ORIGINALS } from "./landing-copy";
import { demoHeading, say, scene } from "./landing-demo";

const VOICE_BARS = [6, 12, 20, 14, 26, 18, 30, 22, 12, 24, 32, 20, 28, 16, 10, 22, 30, 18, 26, 12, 20, 8, 14, 6];
const BAR_GAP = 6;
const WAVE_HEIGHT = 32;
const VOICE = { heard: 9, seconds: 24 };
const NOTE_MAX = 60;

function wave(className: string): string {
  const bars = VOICE_BARS.map((height, i) => `M${i * BAR_GAP + 2} ${(WAVE_HEIGHT - height) / 2 + 1}v${height - 2}`);
  return `<svg class="wave ${className}" viewBox="0 0 ${VOICE_BARS.length * BAR_GAP} ${WAVE_HEIGHT}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="${bars.join("")}"/></svg>`;
}

function voiceCard(sample: LandingSample): string {
  const { heard, seconds } = VOICE;
  const player = `<div class="voice-wave">${wave("unheard")}${wave("heard")}<input type="range" aria-label="Move along the voice message" min="0" max="${seconds}" value="${heard}" aria-valuetext="${heard} of ${seconds} seconds" autocomplete="off" data-needs-script hidden></div>`;
  return `<div class="card voice" style="--heard: ${heard / seconds}">${player}<footer>${say(sample, "voice")}<span class="voice-time">0:09</span></footer></div>`;
}

export function guestbookSection(sample: LandingSample): string {
  const note = (i: number) => `<blockquote class="card note-${i}">${say(sample, `note-${i}`, "p")}<footer>${say(sample, `note-${i}-guest`)}</footer></blockquote>`;
  return `<section class="guestbook demo" aria-labelledby="guestbook-title" data-nearby-script="${clientScriptUrl("guestbook-demo")}">
${demoHeading({ name: "guestbook", title: GUESTBOOK.title, lede: say(sample, "lede-guestbook"), isPaid: GUESTBOOK.paid })}
<div class="tray desk">${scene("guestbook")}
${note(0)}${voiceCard(sample)}${note(1)}
<form class="pen" data-needs-script hidden><label for="your-note">Write one yourself</label><div><input id="your-note" type="text" maxlength="${NOTE_MAX}" autocomplete="off" enterkeyhint="done"><button type="submit">Add it</button></div></form>
</div>
<p class="demo-news" role="status"></p>
</section>`;
}

export function originalsSection(sample: LandingSample): string {
  const { alt, at } = sample.closeUp;
  const focus = at.map((share) => `${share * 100}%`).join(" ");
  return `<section class="originals demo" aria-labelledby="originals-title" data-nearby-script="${clientScriptUrl("magnifier")}">
${demoHeading({ name: "originals", title: ORIGINALS.title, lede: say(sample, "lede-originals") })}
<div class="tray"><div class="viewer"><div class="glass"><img class="glass-photo" data-photo="closeUp.0/display" src="${photoAt(sample, "closeUp.0/display")}" alt="${escapeHtml(alt)}" loading="lazy" style="object-position: ${focus}"><span class="lens" data-needs-script hidden><img alt=""></span></div><div class="viewer-bar">${say(sample, "close-up-guest", "b")}<span class="viewer-hint" data-needs-script hidden>Move the glass over the photo</span>${DOWNLOAD_ICON}</div></div></div>
</section>`;
}
