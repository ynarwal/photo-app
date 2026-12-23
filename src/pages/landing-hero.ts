import { clientScriptUrl } from "../core/client-scripts";
import { SHARE_ORIGIN, escapeHtml, homeLink, photoCount, qrSvg, trusted } from "../core/html";
import { AT_REST, FORMATIONS, SAMPLES, SAMPLE_KINDS, dealPhotos, photoFor, type LandingSample, type Place, type SampleKind } from "../features/demo";
import { ARROW_ICON, PAUSE_ICON, PLUS_ICON } from "../icons";
import { HERO_PRICE, HERO_TITLE } from "./landing-copy";
import { samplesData } from "./landing-demo";
import { TABLE_SKETCHES } from "./landing-table-sketches";

// Same steps as the real counter: 180ms each, at most 5, after a jump. It gives way to a photo that arrives meanwhile.
const COUNTER_SCRIPT = `<script>${trusted(`
(() => {
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
for (const counter of document.querySelectorAll("#counter, .device .counter")) {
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

const SHOW_CONTROLS_SCRIPT = `<script>${trusted(`for (const control of document.querySelectorAll(".hero [data-needs-script]")) control.hidden = false;`)}</script>`;

const LONGEST_TYPED_NAME = 18;

function picker(chosen: SampleKind): string {
  const choices = SAMPLE_KINDS.map((kind) => `<label><input type="radio" name="kind" value="${kind}" autocomplete="off"${kind === chosen ? " checked" : ""}><span>${SAMPLES[kind].label}</span></label>`);
  return `<div class="hero-kinds" data-needs-script hidden>
<div class="hero-tabs" role="radiogroup" aria-label="Kind of event">${choices.join("")}</div>
<input class="hero-typed" type="text" maxlength="${LONGEST_TYPED_NAME}" placeholder="or type yours" aria-label="Type your own event" autocomplete="off" enterkeyhint="done">
</div>`;
}

function lying({ x, y, size, turn, squash }: Place): string {
  return `style="--x:${x.toFixed(2)};--y:${y.toFixed(2)};--size:${size};--turn:${turn.toFixed(1)};--squash:${squash.toFixed(3)}"`;
}

function photosOnTable({ kind, photos }: LandingSample): string {
  const { count, gap, at } = FORMATIONS[kind];
  const prints = Array.from({ length: count }, (_, index) => {
    const { photo, closeUp } = photoFor(index, photos.length);
    const print = `<div class="snap" data-close-up="${closeUp}" ${lying(at(index, AT_REST))}><span><img src="${photos[photo]?.src}/thumb" alt=""></span></div>`;
    return index === gap ? `<noscript>${print}</noscript>` : print;
  });
  return `${prints.join("")}
<button type="button" id="add" aria-label="Add a photo to the gap" data-needs-script hidden ${lying(at(gap, AT_REST))}>${PLUS_ICON}</button>`;
}

function yourPhotos(sample: LandingSample): string {
  const { toSend } = dealPhotos(sample.photos);
  const loose = toSend.map(({ src }, i) => `<button type="button" class="loose" data-src="${src}" aria-label="Add photo ${i + 1} of ${toSend.length}"><img src="${src}/thumb" alt="" draggable="false"></button>`);
  return `<div class="hand" data-needs-script hidden>${loose.join("")}<div class="own-photo"><button type="button" class="own">Use your own</button><p class="own-note">It stays on your device.</p></div><input class="own-file" type="file" accept="image/*" aria-label="Your own photo" hidden></div>`;
}

export function heroSection(sample: LandingSample, lead: string, bandHref: string, ctaHref: string, ctaLabel: string, bandLabel: string): string {
  const { count } = FORMATIONS[sample.kind];
  const onTable = count - 1;
  return `<div class="hero">
<header class="band">
<div class="brand">${homeLink()}<nav aria-label="Site"><a href="/pricing">Pricing</a><a href="${bandHref}">${bandLabel}</a></nav></div>
<div class="hero-text">
<h1>${HERO_TITLE}</h1>
<p class="lead">${lead}</p>
</div>
</header>
<div class="ctas hero-create"><a class="cta" href="${ctaHref}"><span>${ctaLabel}</span>${ARROW_ICON}</a></div>
<p class="hero-price">${HERO_PRICE.map((sentence) => `<span>${sentence}</span>`).join(" ")}</p>
<div class="hero-play">
${picker(sample.kind)}
<div class="table" data-shape="${sample.kind}">
${TABLE_SKETCHES}
${photosOnTable(sample)}
<button type="button" class="tour-pause" aria-label="Pause" hidden>${PAUSE_ICON}</button>
<noscript><a class="table-link" href="${sample.demo}" aria-label="Open the sample event"></a></noscript>
</div>
<div class="table-foot">
<p class="table-count"><b class="table-name">${escapeHtml(sample.name)}</b><span><span class="live-dot"></span><span id="counter" role="img" aria-label="${photoCount(onTable)}">${String(onTable).padStart(3, "0")}</span><span class="count-word">photos</span></span></p>
<p class="table-says" data-needs-script hidden>${escapeHtml(sample.gap)}</p>
${yourPhotos(sample)}
</div>
<p id="hero-news" role="status"></p>
</div>
<div class="ctas hero-try"><a class="cta ghost" href="${sample.demo}">Try the sample</a></div>
<a class="scan" href="${sample.demo}"><span class="scan-qr" data-code>${qrSvg(`${SHARE_ORIGIN}${sample.demo}`)}</span><span>Scan to try it on your phone</span></a>
</div>`;
}

export const heroScripts = () => `${COUNTER_SCRIPT}
${SHOW_CONTROLS_SCRIPT}
${samplesData()}
<script type="module" src="${clientScriptUrl("hero-demo")}"></script>`;
