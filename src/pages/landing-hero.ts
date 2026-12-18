import { clientScriptUrl } from "../core/client-scripts";
import { SHARE_ORIGIN, escapeHtml, formatEventDate, photoCount, qrSvg, trusted, wordmark } from "../core/html";
import { SAMPLES, sampleEvent, type SampleKind, type SamplePhoto } from "../features/demo";
import { ARROW_ICON, CLOSE_ICON, PLUS_ICON } from "../icons";
import { HERO_LEAD, HERO_TITLE } from "./landing-copy";

const TAB_KINDS: SampleKind[] = ["wedding", "trip", "birthday"];
const GRID_PHOTO_COUNT = 11;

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

const TABS_SCRIPT = `<script>${trusted(`
(() => {
const tabs = document.querySelector(".hero-tabs");
const pair = document.querySelector(".pair");
tabs.hidden = false;
tabs.addEventListener("click", (event) => {
  const tab = event.target.closest("button");
  if (!tab) return;
  for (const other of tabs.children) other.setAttribute("aria-pressed", String(other === tab));
  for (const name of pair.querySelectorAll(".top > :first-child")) name.textContent = tab.dataset.name;
  for (const date of pair.querySelectorAll(".dateline")) date.textContent = tab.dataset.date;
  for (const note of pair.querySelectorAll(".hello")) note.textContent = tab.dataset.note;
});
})();
`)}</script>`;

function tile(photo: SamplePhoto): string {
  return `<figure><img class="thumb loaded" src="${thumbUrl(photo)}" alt=""></figure>`;
}

function thumbUrl(photo: SamplePhoto): string {
  return `/e/demo/photos/${photo.id}/thumb`;
}

function heroTabs(): string {
  const tabs = TAB_KINDS.map((kind, i) => {
    const event = sampleEvent(kind);
    const words = `data-name="${escapeHtml(event.name)}" data-date="${escapeHtml(formatEventDate(event.event_date))}" data-note="${escapeHtml(SAMPLES[kind].note)}"`;
    return `<button type="button" aria-pressed="${i === 0}" ${words}>${SAMPLES[kind].label}</button>`;
  });
  return `<div class="hero-tabs" role="group" aria-label="Sample event" hidden>${tabs.join("")}</div>`;
}

function picker(choices: SamplePhoto[]): string {
  const buttons = choices
    .map((photo, i) => `<button type="button" data-src="${thumbUrl(photo)}" aria-label="Photo ${i + 1} of ${choices.length}"><img src="${thumbUrl(photo)}" alt=""></button>`)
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

function guestPage({ tag, hook }: Page, photos: SamplePhoto[]): string {
  const event = sampleEvent();
  return `<div class="page" aria-hidden="true">
<div${hook("top")} class="top">
<${tag}>${escapeHtml(event.name)}</${tag}>
<p${hook("dateline")} class="dateline">${formatEventDate(event.event_date)}</p>
<span class="live-dot"></span>
<span${hook("counter")} class="counter" role="img" aria-label="${photoCount(photos.length)}">${String(photos.length).padStart(3, "0")}</span>
<span class="count-word">photos</span>
</div>
<div${hook("tabs")} class="track"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span><span class="tab" aria-pressed="false">Highlights</span></div>
<p class="hello">${escapeHtml(SAMPLES.wedding.note)}</p>
<div${hook("grid")} class="photos">${photos.map(tile).join("")}</div>
</div>`;
}

export function heroSection(ctaHref: string, ctaLabel: string, bandLabel: string): string {
  const [first, second, third, next, ...rest] = SAMPLES.wedding.photos;
  const choices = [first, second, third].filter((photo) => photo !== undefined);
  const photos = rest.slice(0, GRID_PHOTO_COUNT);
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
${heroTabs()}
<div class="pair" data-next="${next ? thumbUrl(next) : ""}">
<div class="device back" aria-hidden="true"><div class="screen"><div class="frame">
${guestPage(BACK, photos)}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div>
</div></div></div>
<div class="device phone" role="group" aria-label="Priya’s phone"><div class="screen"><div class="frame">
${guestPage(FRONT, photos)}
<p class="tap-hint" aria-hidden="true" hidden>Tap to add a photo</p>
<div id="bar" class="bar"><button type="button" id="add" class="shutter" aria-label="Add photos" aria-expanded="false" aria-controls="hero-picker">${PLUS_ICON}</button></div>
${picker(choices)}
</div></div><noscript><a class="device-link" href="/demo" aria-label="Open the sample event"></a></noscript></div>
<p class="owner">Priya’s phone</p>
<p class="owner back-owner">Everyone else’s</p>
</div>
<p id="hero-news" role="status"></p>
</div>
<div class="ctas hero-try"><a class="cta ghost" href="/demo">Try a sample event</a></div>
<a class="scan" href="/demo"><span class="scan-qr">${qrSvg(`${SHARE_ORIGIN}/demo`)}</span><span>Scan to try it on your phone</span></a>
</div>`;
}

export const HERO_SCRIPTS = `${COUNTER_SCRIPT}
${TABS_SCRIPT}
<script type="module" src="${clientScriptUrl("hero-demo")}"></script>`;
