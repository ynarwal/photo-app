import type { SampleKind } from "../features/demo";
import { SHARE_ORIGIN, escapeHtml, previewTags, trusted, wordmark } from "../core/html";
import { ARROW_ICON, DOWNLOAD_ICON } from "../icons";
import {
  CHAT_POINTS,
  CHAT_TITLE,
  CLOSING_TITLE,
  DEMO_TILE,
  FAQ_TITLE,
  GUESTBOOK,
  HOW,
  ORIGINALS,
  QUESTIONS,
  STEP_TEXTS,
  TILES,
  TILES_TITLE,
} from "./landing-copy";
import { accessSection } from "./landing-access";
import { NEARBY_SCRIPTS, landingSample, planTag, samplePhoto, say } from "./landing-demo";
import { heroScripts, heroSection } from "./landing-hero";
import { pricingSection } from "./landing-price";
import { revealSection } from "./landing-reveal";
import { SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { stylesheetLink } from "./stylesheet";
import { bigScreenSection } from "./landing-big-screen";
import { tableTentSection } from "./landing-table-tent";

const LANDING_DESCRIPTION = "Photo sharing for weddings, trips and parties, free for small events. No cap on photos, and no app to install. Guests scan a QR code and add photos.";
const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";

// Without JavaScript or with reduced motion, nothing is hidden.
const FADE_SCRIPT = `<script>${trusted(`
(() => {
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
if (!("IntersectionObserver" in window)) return;
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add("shown");
    observer.unobserve(entry.target);
  }
});
for (const section of document.querySelectorAll(".landing main > section")) {
  section.classList.add("fade");
  observer.observe(section);
}
})();
`)}</script>`;

// The bar shows once the headline is gone and hides wherever the same buttons are already on screen.
const STICKY_BAR_SCRIPT = `<script>${trusted(`
(() => {
if (!("IntersectionObserver" in window)) return;
const bar = document.querySelector(".sticky-bar");
const onScreen = new Set([document.querySelector(".landing .band")]);
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) onScreen.add(entry.target);
    else onScreen.delete(entry.target);
  }
  bar.hidden = onScreen.size > 0;
});
for (const place of document.querySelectorAll(".landing :is(.band, .hero-create, .closing)")) observer.observe(place);
})();
`)}</script>`;

type Split = { name: string; title: string; text: string; frame: string; noteClass?: string; paid?: boolean };

function paidMark(paid: boolean | undefined): string {
  return paid ? planTag(true) : "";
}

function splitSection({ name, title, text, frame, noteClass, paid }: Split, flipped: boolean): string {
  const layout = flipped ? "split flip" : "split";
  const stage = flipped ? "stage raised" : "stage cobalt";
  const note = noteClass ? `<p class="${noteClass}">` : "<p>";
  return `<section class="${name}" aria-labelledby="${name}-title">
<div class="${layout}">
<h2 id="${name}-title">${title}</h2>
<div class="${stage}">${frame}</div>
${note}${paidMark(paid)}${text}</p>
</div>
</section>`;
}

function items(list: string[]): string {
  return list.map((text) => `<li>${text}</li>`).join("");
}

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN, kind: SampleKind = "wedding"): string {
  const bandLabel = isHost ? "Your events" : "Sign in";
  const ctaHref = isHost ? "/host" : "/login";
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const sample = landingSample(kind);
  const miniBand = say(sample, "name", "div", "mini-band");
  const miniGrid = (places: number[]) => `<div class="mini-grid">${places.map((place) => samplePhoto(sample, `${place}/thumb`)).join("")}</div>`;
  const before = `${miniBand}${miniGrid([1, 2, 3, 4, 5, 6])}<div class="mini-dim"></div>`;
  const screens = [
    `${before}<div class="mini-sheet">${say(sample, "guest-0", "div", "mini-field")}<div class="mini-btn">Join</div></div>`,
    `${before}<div class="mini-sheet"><div class="mini-option">Photo library</div><div class="mini-option">Take photo</div></div>
<div class="mini-shutter"></div>`,
    `${miniBand}${miniGrid([0, 1, 2, 3, 4, 5, 6])}`,
  ];
  const steps = STEP_TEXTS.map((text, i) => `<li><figure class="mini" role="img" aria-label="${text}">${screens[i]}</figure><p class="step-text" aria-hidden="true">${text}</p></li>`).join("");
  const viewerScreen = `<figure class="mini single mini-viewer" role="img" aria-label="A guest’s photo, shown whole, with a full-size download">
${samplePhoto(sample, "0/thumb")}
<div class="mini-viewer-bar">${say(sample, "sender", "b")}<span class="mini-pill">${DOWNLOAD_ICON}</span></div>
</figure>`;
  const guestbookScreen = `<figure class="mini single" role="img" aria-label="Guestbook: notes and voice messages from guests">${miniBand}<div class="mini-notes"><p>${say(sample, "note-0-guest", "b")}${say(sample, "note-0")}</p><p>${say(sample, "voice", "b")}<span class="mini-voice"></span>0:24</p><p>${say(sample, "note-1-guest", "b")}${say(sample, "note-1")}</p></div></figure>`;
  const splits: Split[] = [
    { name: "how", ...HOW, frame: `<ol class="steps">${steps}</ol>` },
    { name: "originals", ...ORIGINALS, frame: viewerScreen },
    { name: "guestbook", ...GUESTBOOK, frame: guestbookScreen },
  ];
  const sections = splits.map((split, i) => splitSection(split, i % 2 === 1));
  sections.splice(2, 0, bigScreenSection(sample), tableTentSection(isHost, sample));
  const splitSections = sections.join("\n");
  const tiles = TILES.map((tile) => `<div class="tile"><h3>${tile.title}</h3><p>${paidMark(tile.paid)}${tile.text}</p></div>`).join("");
  const demoTile = `<a class="tile link" href="${sample.demo}" aria-labelledby="demo-tile-title"><h3 id="demo-tile-title">${DEMO_TILE.title}</h3><p>${DEMO_TILE.text}</p><span class="tile-arrow">${ARROW_ICON}</span></a>`;
  const questions = QUESTIONS.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos: one link for everyone’s photos</title>
<meta name="description" content="${LANDING_DESCRIPTION}">
<link rel="canonical" href="${escapeHtml(origin)}/">
${previewTags("Photos: one link for everyone’s photos", LANDING_SUBHEAD)}
${stylesheetLink()}
</head>
<body class="landing" data-kind="${kind}">
${heroSection(sample, ctaHref, ctaLabel, bandLabel)}
<main>
${splitSections}
${accessSection(sample)}
${revealSection(sample)}
<section class="tiles" aria-labelledby="tiles-title">
<h2 id="tiles-title">${TILES_TITLE}</h2>
<div class="tile-grid">${tiles}${demoTile}</div>
</section>
<section class="chat" aria-labelledby="chat-title">
<h2 id="chat-title">${CHAT_TITLE}</h2>
<ul class="chat-points">${items(CHAT_POINTS)}</ul>
</section>
${pricingSection(sample)}
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
${questions}
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : "/login"}">Make your event</a><a class="cta ghost" href="${sample.demo}">See the sample first</a></div>
</section>
</main>
<div class="sticky-bar" hidden><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="${sample.demo}">Try the sample</a></div>
<footer>${wordmark()}<a href="${sample.demo}">Sample event</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>Looking for an event? Open the link or QR code your host shared.</small></footer>
${heroScripts()}
${NEARBY_SCRIPTS}
${FADE_SCRIPT}
${STICKY_BAR_SCRIPT}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
