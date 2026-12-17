import { PRICE_LIST } from "../features/plans";
import { SAMPLE_PHOTOS, sampleEvent } from "../features/demo";
import { APP_NAME, SHARE_ORIGIN, escapeHtml, formatEventDate, photoCount, previewTags, qrSvg, trusted, wordmark } from "../core/html";
import { ARROW_ICON, DOWNLOAD_ICON, PLUS_ICON } from "../icons";
import {
  CHAT_POINTS,
  CHAT_TITLE,
  CLOSING_TITLE,
  DEMO_TILE,
  FAQ_TITLE,
  GUESTBOOK,
  HERO_LEAD,
  HERO_TITLE,
  HOW,
  ORIGINALS,
  PAID_MARK,
  PRICING_FEATURES,
  PRICING_NOTE,
  PRICING_TEXT,
  PRICING_TITLE,
  PRINT,
  QUESTIONS,
  REVEAL,
  SLIDESHOW,
  STEP_TEXTS,
  TILES,
  TILES_TITLE,
} from "./landing-copy";
import { SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { stylesheetLink } from "./stylesheet";

const LANDING_DESCRIPTION = "Photo sharing for weddings, trips and parties, free for small events. No cap on photos, and no app to install. Guests scan a QR code and add photos.";
const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";
const PREVIEW_TILE_COUNT = 12;

// Same steps as the real counter: 180ms each, at most 5, after a jump.
const COUNTER_SCRIPT = `<script>${trusted(`
(() => {
const counter = document.querySelector(".phone #counter");
const target = Number(counter.textContent);
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
let shown = Math.max(0, target - 5);
const show = () => { counter.textContent = String(shown).padStart(3, "0"); };
show();
const timer = setInterval(() => {
  shown += 1;
  show();
  if (shown >= target) clearInterval(timer);
}, 180);
})();
`)}</script>`;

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

// The bar shows once the hero is gone and hides over the closing call to action.
const STICKY_BAR_SCRIPT = `<script>${trusted(`
(() => {
if (!("IntersectionObserver" in window)) return;
const bar = document.querySelector(".sticky-bar");
const hero = document.querySelector(".landing .band");
const closing = document.querySelector(".landing .closing");
let heroInView = true;
let closingInView = false;
const update = () => { bar.hidden = heroInView || closingInView; };
new IntersectionObserver((entries) => {
  heroInView = entries[entries.length - 1].isIntersecting;
  update();
}).observe(hero);
new IntersectionObserver((entries) => {
  closingInView = entries[entries.length - 1].isIntersecting;
  update();
}).observe(closing);
})();
`)}</script>`;

const HERO_EVENTS = [
  { label: "Trip", name: "Lisbon trip", date: "2026-09-12" },
  { label: "Birthday", name: "Sam turns 30", date: "2026-10-24" },
];

const HERO_TABS_SCRIPT = `<script>${trusted(`
(() => {
const tabs = document.querySelector(".hero-tabs");
const title = document.querySelector(".phone #top h1");
const dateline = document.querySelector(".phone #dateline");
tabs.hidden = false;
tabs.addEventListener("click", (event) => {
  const tab = event.target.closest("button");
  if (!tab) return;
  for (const other of tabs.children) other.setAttribute("aria-pressed", String(other === tab));
  title.textContent = tab.dataset.name;
  dateline.textContent = tab.dataset.date;
});
})();
`)}</script>`;

type Split = { name: string; title: string; text: string; frame: string; noteClass?: string; paid?: boolean };

function paidMark(paid: boolean | undefined): string {
  return paid ? `<span class="paid-mark">${PAID_MARK}</span>` : "";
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

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN): string {
  const bandLabel = isHost ? "Your events" : "Sign in";
  const ctaHref = isHost ? "/host" : "/login";
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const event = sampleEvent();
  const eventName = escapeHtml(event.name);
  const phoneTiles = SAMPLE_PHOTOS.slice(0, PREVIEW_TILE_COUNT)
    .map((photo) => `<figure><img class="thumb loaded" src="/e/demo/photos/${photo.id}/thumb" alt=""></figure>`)
    .join("");
  const miniBand = `<div class="mini-band">${eventName}</div>`;
  const miniTile = (photoId: string, className = "") => `<img class="${className}" src="/e/demo/photos/${photoId}/thumb" alt="">`;
  const miniGrid = (cells: string) => `<div class="mini-grid">${cells}</div>`;
  const oldTiles = SAMPLE_PHOTOS.slice(1, 7)
    .map((photo) => miniTile(photo.id))
    .join("");
  const screens = [
    `${miniBand}${miniGrid(oldTiles)}<div class="mini-dim"></div>
<div class="mini-sheet"><div class="mini-field">Maya</div><div class="mini-btn">Join</div></div>`,
    `${miniBand}${miniGrid(oldTiles)}<div class="mini-dim"></div>
<div class="mini-sheet"><div class="mini-option">Photo library</div><div class="mini-option">Take photo</div></div>
<div class="mini-shutter"></div>`,
    `${miniBand}${miniGrid(miniTile(SAMPLE_PHOTOS[0].id, "landed") + oldTiles)}`,
  ];
  const steps = STEP_TEXTS.map((text, i) => `<li><figure class="mini" role="img" aria-label="${text}">${screens[i]}</figure><p class="step-text" aria-hidden="true">${text}</p></li>`).join("");
  const portrait = SAMPLE_PHOTOS.find((photo) => photo.portrait) ?? SAMPLE_PHOTOS[0];
  const uploader = escapeHtml(portrait.guest);
  const viewerScreen = `<figure class="mini single mini-viewer" role="img" aria-label="A photo from ${uploader}, shown whole, with a full-size download">
<img src="/e/demo/photos/${portrait.id}/thumb" alt="">
<div class="mini-viewer-bar"><b>${uploader}</b><span class="mini-pill">${DOWNLOAD_ICON}</span></div>
</figure>`;
  const guestbookScreen = `<figure class="mini single" role="img" aria-label="Guestbook: notes and voice messages from guests">${miniBand}<div class="mini-notes"><p><b>Priya</b>So happy for you two!</p><p><b>Sam</b><span class="mini-voice"></span>0:24</p><p><b>Nana Rose</b>Dance floor at 80. Still got it.</p><p><b>Jordan</b><span class="mini-voice"></span>0:51</p><p><b>Sam</b>Best first dance I’ve ever seen.</p></div></figure>`;
  const revealScreen = `<figure class="mini single" role="img" aria-label="Surprise reveal: photos open Saturday, 6 pm">${miniBand}${miniGrid(SAMPLE_PHOTOS.map((photo) => miniTile(photo.id)).join(""))}<div class="mini-dim"></div><div class="mini-lock">Photos open Saturday, 6 pm</div></figure>`;
  const heroChoices = [{ label: "Wedding", name: event.name, date: formatEventDate(event.event_date) }].concat(
    HERO_EVENTS.map((choice) => ({ ...choice, date: formatEventDate(choice.date) })),
  );
  const heroTabs = heroChoices
    .map((choice, i) => `<button type="button" aria-pressed="${i === 0}" data-name="${escapeHtml(choice.name)}" data-date="${escapeHtml(choice.date)}">${choice.label}</button>`)
    .join("");
  const sampleLink = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const sampleLinkText = escapeHtml(sampleLink.replace(/^https?:\/\//, ""));
  const slideFrame = `<a class="slide-frame" href="/demo" aria-label="Open the sample event">
<img src="/e/demo/photos/${SAMPLE_PHOTOS[0].id}/display" alt="">
<div class="slide-corner"><div class="slide-qr">${qrSvg(sampleLink)}</div><b>${eventName}</b></div>
</a>`;
  const printFrames = `<div class="tent-stack">
<div class="qr-card" aria-hidden="true"><div class="qr-card-code">${qrSvg(sampleLink)}</div><b>${eventName}</b></div>
<div class="tent" aria-label="Table tent for ${eventName}">
<div class="tent-qr">${qrSvg(sampleLink)}</div>
<div class="tent-text">
<h3>${eventName}</h3>
<p class="tent-when">${formatEventDate(event.event_date)}</p>
<p class="tent-how">Scan to add your photos, no app needed</p>
<p class="tent-url"><span>Or type</span>${sampleLinkText}</p>
</div>
</div>
</div>`;
  const splits: Split[] = [
    { name: "how", ...HOW, frame: `<ol class="steps">${steps}</ol>` },
    { name: "originals", ...ORIGINALS, frame: viewerScreen },
    { name: "screen-show", ...SLIDESHOW, frame: slideFrame, noteClass: "slide-note" },
    { name: "print", ...PRINT, frame: printFrames, noteClass: "print-note" },
    { name: "guestbook", ...GUESTBOOK, frame: guestbookScreen },
    { name: "reveal", ...REVEAL, frame: revealScreen },
  ];
  const splitSections = splits.map((split, i) => splitSection(split, i % 2 === 1)).join("\n");
  const tiles = TILES.map((tile) => `<div class="tile"><h3>${tile.title}</h3><p>${paidMark(tile.paid)}${tile.text}</p></div>`).join("");
  const demoTile = `<a class="tile link" href="/demo" aria-labelledby="demo-tile-title"><h3 id="demo-tile-title">${DEMO_TILE.title}</h3><p>${DEMO_TILE.text}</p><span class="tile-arrow">${ARROW_ICON}</span></a>`;
  const prices = PRICE_LIST.map((tier) => `<li><span class="title">Up to ${tier.guests} guests</span><span class="price">${tier.label}</span></li>`).join("");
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
<body class="landing">
<div class="hero">
<header class="band">
<div class="brand">${wordmark()}<a href="${ctaHref}">${bandLabel}</a></div>
<div class="hero-text">
<h1>${HERO_TITLE}</h1>
<p class="lead">${HERO_LEAD}</p>
<div class="ctas"><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="/demo">Try a sample event</a></div>
</div>
</header>
<div class="hero-phone">
<a class="phone" href="/demo" aria-label="Open the sample event">
<div class="screen">
<div class="frame">
<header id="top">
<h1>${eventName}</h1>
<span class="live-dot" aria-hidden="true"></span>
<span id="counter" role="img" aria-label="${photoCount(SAMPLE_PHOTOS.length)}">${String(SAMPLE_PHOTOS.length).padStart(3, "0")}</span>
<span class="count-word" aria-hidden="true">photos</span>
<p id="dateline">${formatEventDate(event.event_date)}</p>
</header>
<div id="toolbar"><nav id="tabs" aria-label="Photos"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span></nav></div>
<div id="roll"><div id="grid">${phoneTiles}</div></div>
<div id="bar"><span id="add">${PLUS_ICON}</span></div>
</div>
</div>
</a>
<div class="hero-tabs" role="group" aria-label="Sample event" hidden>${heroTabs}</div>
<a class="scan" href="/demo"><span class="scan-qr">${qrSvg(`${SHARE_ORIGIN}/demo`)}</span><span>Scan to try it on your phone</span></a>
</div>
</div>
<main>
${splitSections}
<section class="tiles" aria-labelledby="tiles-title">
<h2 id="tiles-title">${TILES_TITLE}</h2>
<div class="tile-grid">${tiles}${demoTile}</div>
</section>
<section class="chat" aria-labelledby="chat-title">
<h2 id="chat-title">${CHAT_TITLE}</h2>
<ul class="chat-points">${items(CHAT_POINTS)}</ul>
</section>
<section class="pricing" aria-labelledby="pricing-title">
<h2 id="pricing-title">${PRICING_TITLE}</h2>
<p>${PRICING_TEXT}</p>
<ul class="price-list">${prices}</ul>
<p class="price-features">${PRICING_FEATURES}</p>
<p class="price-note">${PRICING_NOTE}</p>
</section>
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
${questions}
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : "/login"}">Make your event</a><a class="cta ghost" href="/demo">See the sample first</a></div>
</section>
</main>
<div class="sticky-bar" hidden><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="/demo">Try the sample</a></div>
<footer><b>${APP_NAME}</b><a href="/demo">Sample event</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>Looking for an event? Open the link or QR code your host shared.</small></footer>
${COUNTER_SCRIPT}
${HERO_TABS_SCRIPT}
${FADE_SCRIPT}
${STICKY_BAR_SCRIPT}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
