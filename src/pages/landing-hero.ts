import { clientScriptUrl } from "../core/client-scripts";
import { SHARE_ORIGIN, escapeHtml, formatEventDate, photoCount, qrSvg, trusted, wordmark } from "../core/html";
import { SAMPLES, SAMPLE_KINDS, dealPhotos, demoPath, sampleEvent, type LandingSample, type LandingSamples, type SampleKind } from "../features/demo";
import { ARROW_ICON, CAMERA_PLUS_ICON, CLOSE_ICON, PLUS_ICON } from "../icons";
import { HERO_LEAD, HERO_TITLE } from "./landing-copy";

// Same steps as the real counter: 180ms each, at most 5, after a jump. It gives way to a photo that arrives meanwhile.
const COUNTER_SCRIPT = `<script>${trusted(`
(() => {
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
for (const counter of document.querySelectorAll(".device .counter")) {
  const target = Number(counter.textContent);
  let shown = Math.max(0, target - 5);
  const show = () => { counter.textContent = String(shown).padStart(3, "0"); };
  show();
  const timer = setInterval(() => {
    const isOvertaken = Number(counter.textContent) !== shown;
    if (isOvertaken) return clearInterval(timer);
    shown += 1;
    show();
    if (shown >= target) clearInterval(timer);
  }, 180);
}
})();
`)}</script>`;

const SWITCHER_SCRIPT = `<script>${trusted(`document.querySelector(".hero-tabs").hidden = false;`)}</script>`;

export function landingSample(kind: SampleKind): LandingSample {
  const { note, challenges, photos } = SAMPLES[kind];
  const event = sampleEvent(kind);
  const base = `/e/${event.share_token}`;
  return {
    kind,
    name: event.name,
    date: formatEventDate(event.event_date),
    note,
    challenges,
    photos: photos.map(({ id, guest }) => ({ src: `${base}/photos/${id}`, guest })),
    demo: demoPath(kind),
    qr: `${base}/qr.svg`,
  };
}

function samplesData(): string {
  const samples: LandingSamples = { wedding: landingSample("wedding"), birthday: landingSample("birthday"), trip: landingSample("trip"), work: landingSample("work") };
  return `<template id="landing-samples">${escapeHtml(JSON.stringify(samples))}</template>`;
}

function switcher(chosen: SampleKind): string {
  const choices = SAMPLE_KINDS.map((kind) => `<label><input type="radio" name="kind" value="${kind}" autocomplete="off"${kind === chosen ? " checked" : ""}><span>${SAMPLES[kind].label}</span></label>`);
  return `<div class="hero-tabs" role="radiogroup" aria-label="Kind of event" hidden><span class="key"></span>${choices.join("")}</div>`;
}

function picker(photos: LandingSample["photos"]): string {
  const buttons = photos
    .map(({ src }, i) => `<button type="button" data-src="${src}/thumb" aria-label="Photo ${i + 1} of ${photos.length}"><img src="${src}/thumb" alt=""></button>`)
    .join("");
  return `<div class="picker-scrim"></div>
<div class="picker" id="hero-picker" role="dialog" aria-label="Pick a photo" inert>
<div class="picker-head"><p>Pick a photo</p><button type="button" class="picker-close" aria-label="Close">${CLOSE_ICON}</button></div>
<div class="picker-photos">${buttons}</div>
<button type="button" class="own secondary">Use your own photo</button>
<p class="own-note" role="status">It stays on your device.</p>
<input type="file" accept="image/*" aria-label="Your own photo" hidden>
</div>`;
}

type Page = { tag: "h1" | "b"; hook: (id: string) => string };

// Only the front phone carries the guest page's ids, so each stays unique on the page.
const FRONT: Page = { tag: "h1", hook: (id) => ` id="${id}"` };
const BACK: Page = { tag: "b", hook: () => "" };

function guestPage({ tag, hook }: Page, sample: LandingSample): string {
  const { shown } = dealPhotos(sample.photos);
  const tiles = shown.map(({ src }) => `<figure><img class="thumb loaded" src="${src}/thumb" alt=""></figure>`).join("");
  const challenges = sample.challenges.map((prompt) => `<li>${CAMERA_PLUS_ICON}<b>${escapeHtml(prompt)}</b></li>`).join("");
  return `<div class="page" aria-hidden="true">
<div${hook("top")} class="top">
<${tag}>${escapeHtml(sample.name)}</${tag}>
<p${hook("dateline")} class="dateline">${sample.date}</p>
<span class="live-dot"></span>
<span${hook("counter")} class="counter" role="img" aria-label="${photoCount(shown.length)}">${String(shown.length).padStart(3, "0")}</span>
<span class="count-word">photos</span>
</div>
<div class="challenges"><p>Photo challenges</p><ul>${challenges}</ul></div>
<div${hook("tabs")} class="track"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span><span class="tab" aria-pressed="false">Highlights</span></div>
<p class="hello">${escapeHtml(sample.note)}</p>
<div${hook("grid")} class="photos">${tiles}</div>
</div>`;
}

export function heroSection(kind: SampleKind, ctaHref: string, ctaLabel: string, bandLabel: string): string {
  const sample = landingSample(kind);
  const owner = `${escapeHtml(sample.photos[0]?.guest ?? "")}’s phone`;
  return `<div class="hero">
<header class="band">
<div class="brand">${wordmark()}<a href="${ctaHref}">${bandLabel}</a></div>
<div class="hero-text">
<h1>${HERO_TITLE}</h1>
<p class="lead">${HERO_LEAD}</p>
</div>
</header>
<div class="ctas hero-create"><a class="cta" href="${ctaHref}">${ctaLabel}${ARROW_ICON}</a></div>
<div class="hero-phone">
${switcher(kind)}
<div class="pair">
<div class="device back" aria-hidden="true"><div class="screen"><div class="frame">
${guestPage(BACK, sample)}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div>
</div></div></div>
<div class="device phone" role="group" aria-label="${owner}"><div class="screen"><div class="frame">
${guestPage(FRONT, sample)}
<p class="tap-hint" aria-hidden="true" hidden>Tap to add a photo</p>
<div id="bar" class="bar"><button type="button" id="add" class="shutter" aria-label="Add photos" aria-expanded="false" aria-controls="hero-picker">${PLUS_ICON}</button></div>
${picker(dealPhotos(sample.photos).toSend)}
</div></div><noscript><a class="device-link" href="${sample.demo}" aria-label="Open the sample event"></a></noscript></div>
<p class="owner">${owner}</p>
<p class="owner back-owner">Everyone else’s</p>
</div>
<p id="hero-news" role="status"></p>
</div>
<div class="ctas hero-try"><a class="cta ghost" href="${sample.demo}">Try a sample event</a></div>
<a class="scan" href="${sample.demo}"><span class="scan-qr">${qrSvg(`${SHARE_ORIGIN}${sample.demo}`)}</span><span>Scan to try it on your phone</span></a>
</div>`;
}

export const heroScripts = () => `${COUNTER_SCRIPT}
${SWITCHER_SCRIPT}
${samplesData()}
<script type="module" src="${clientScriptUrl("hero-demo")}"></script>`;
