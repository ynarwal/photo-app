import { sampleEvent } from "../demo";
import { SAMPLE_PHOTOS } from "../demo-photos";
import { APP_NAME, SHARE_ORIGIN, escapeHtml, formatEventDate, photoCount, previewTags, qrSvg, trusted } from "../html";
import { CAMERA_PLUS_ICON } from "../icons";
import { SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { STYLES } from "./styles";

const LANDING_DESCRIPTION = "Free photo sharing for weddings, trips and parties. No cap on photos or guests, and no app to install. Guests scan a QR code and add photos.";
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

const PROMISE = "Free, with no cap on photos or guests. Guests don’t install or sign up for anything.";

const KEEP_LINE = "Photos are kept for 90 days. Download them all as a zip before they’re deleted.";

const STEP_TEXTS = [
  "Guests scan the QR code and type their name once.",
  "They tap the shutter and pick photos from their camera roll.",
  "Every photo lands in the grid for everyone to see and download.",
];

const SLIDESHOW_TEXT = "Photos appear on the screen as guests add them, with the QR code in the corner so the room can join.";

const PRINT_TEXT = "Print this table tent from your event, fold it, and every table has its own way in.";

const CHAT_POINTS = [
  "Group chats usually shrink photos when they send them. Here, a download is the file the guest added.",
  "Guests don’t join a group or share their phone number. They open the link and type their name.",
  "Every photo is in one grid, and you can download them all as a zip.",
];

const FEATURE_TITLES = ["Slideshow", "Print kit", "Guestbook", "Surprise reveal"];

const FEATURE_TEXTS = [
  "A live slideshow for a screen at the venue, with the QR code in the corner so the room can join.",
  "Print QR cards, a table tent and a welcome sign, each with the link typed out.",
  "Guests leave the hosts a written note or a voice message, and the host can tidy them.",
  "Choose when guests see each other’s photos: right away, from a time you pick, or never.",
];

const MORE_FEATURES =
  "Guests can add lots of photos at once, and if the signal drops, uploads try again. iPhone photos open on every phone and laptop. They can like and comment, see just their own photos, and download any photo at full quality or a zip of the lot. Hosts can use albums and a Highlights row, approve photos before anyone else sees them, and add a password or make the event invite-only by email. Photo challenges file each photo in its album, and ready-made messages invite guests. The host can turn on finding the photos you’re in.";

const QUESTIONS = [
  ["Is it really free?", "Yes. There’s nothing to pay and no cap on photos or guests. Each photo can be up to 25 MB."],
  ["Do guests need an app or an account?", "No. They open the link in their phone’s browser and type their name once."],
  ["Who can see the photos?", "Only people with the event’s link. You can add a password, or make the event invite-only so each guest gets their own link by email. Nothing is sent to analytics or ad services."],
  ["Do I get the original files?", "Yes. Downloads are the file the guest added. iPhone HEIC photos are saved as full-size JPEGs so they open everywhere."],
  ["How long are photos kept?", "Events and their photos are deleted after 90 days. The host gets a warning email first, with a link to download every photo as a zip, and can extend once."],
  ["Does it take videos?", "No, photos only."],
  ["What if the wifi is bad at the venue?", "Photos wait on the guest’s phone and try again when the signal comes back, so nothing is lost. Guests can keep taking photos meanwhile."],
  ["Is there a limit on uploads?", "One guest can add up to 500 photos an hour to an event. Real guests never reach it. It only stops a script or a stuck phone."],
  ["Can a guest take a photo back?", "Yes. Guests can delete their own photos, and the host can delete any photo."],
];

function items(list: string[]): string {
  return list.map((text) => `<li>${text}</li>`).join("");
}

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN): string {
  const bandLabel = isHost ? "Your events" : "Sign in";
  const ctaHref = isHost ? "/host" : "/login";
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const event = sampleEvent();
  const tiles = SAMPLE_PHOTOS.slice(0, PREVIEW_TILE_COUNT)
    .map((photo) => `<figure><img class="thumb loaded" src="/e/demo/photos/${photo.id}/thumb" alt=""></figure>`)
    .join("");
  const miniBand = `<div class="mini-band">${escapeHtml(event.name)}</div>`;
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
  const steps = STEP_TEXTS.map((text, i) => `<li><figure class="mini" role="img" aria-label="${text}">${screens[i]}</figure><p>${text}</p></li>`).join("");
  const slideshowScreen = `<div class="mini-slide"><img src="/e/demo/photos/${SAMPLE_PHOTOS[0].id}/thumb" alt=""><div class="mini-slide-corner"><b>${escapeHtml(event.name)}</b><span class="mini-qr"></span></div></div>`;
  const printScreen = `<div class="mini-tent"><b>${escapeHtml(event.name)}</b><span class="mini-qr"></span><span>Scan to add your photos</span></div>`;
  const guestbookScreen = `${miniBand}<div class="mini-notes"><p><b>Maya</b>So happy you came!</p><p><b>Theo</b><span class="mini-voice"></span>0:24</p></div>`;
  const revealScreen = `${miniBand}${miniGrid(oldTiles)}<div class="mini-dim"></div><div class="mini-lock">Photos open Saturday, 6 pm</div>`;
  const featureScreens = [slideshowScreen, printScreen, guestbookScreen, revealScreen];
  const featureRows = FEATURE_TITLES.map(
    (title, i) =>
      `<li class="feature-row"><figure class="mini wide" role="img" aria-label="${title}">${featureScreens[i]}</figure><div><h3>${title}</h3><p>${FEATURE_TEXTS[i]}</p></div></li>`,
  ).join("");
  const heroChoices = [{ label: "Wedding", name: event.name, date: formatEventDate(event.event_date) }].concat(
    HERO_EVENTS.map((choice) => ({ ...choice, date: formatEventDate(choice.date) })),
  );
  const heroTabs = heroChoices
    .map((choice, i) => `<button type="button" aria-pressed="${i === 0}" data-name="${escapeHtml(choice.name)}" data-date="${escapeHtml(choice.date)}">${choice.label}</button>`)
    .join("");
  const sampleLink = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const sampleLinkText = escapeHtml(sampleLink.replace(/^https?:\/\//, ""));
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
${STYLES}
</head>
<body class="landing">
<header class="band">
<div class="brand"><strong>Photos</strong><a href="${ctaHref}">${bandLabel}</a></div>
<div class="hero">
<h1>One link for everyone’s photos.</h1>
<p class="lead">Make an event for your wedding, trip or party. Guests scan a QR code and add their photos from their phone. You get every photo as the original file, with iPhone HEIC photos saved as JPEGs.</p>
<div class="ctas"><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="/demo">Try a sample event</a></div>
<p class="promise">${PROMISE}</p>
<p class="promise keep">${KEEP_LINE}</p>
</div>
</header>
<main>
<div class="top">
<div class="phone-row">
<a class="phone" href="/demo" aria-label="Open the sample event">
<div class="screen">
<div class="frame">
<header id="top">
<h1>${escapeHtml(event.name)}</h1>
<span id="counter" role="img" aria-label="${photoCount(SAMPLE_PHOTOS.length)}">${String(SAMPLE_PHOTOS.length).padStart(3, "0")}</span>
<p id="dateline">${formatEventDate(event.event_date)}</p>
</header>
<div id="toolbar"><nav id="tabs" aria-label="Photos"><span class="tab" aria-pressed="true">All photos</span><span class="tab" aria-pressed="false">Mine</span></nav></div>
<div id="roll"><div id="grid">${tiles}</div></div>
<div id="bar"><span id="add">${CAMERA_PLUS_ICON}</span></div>
</div>
</div>
</a>
<a class="scan" href="/demo"><span class="scan-qr">${qrSvg(`${SHARE_ORIGIN}/demo`)}</span><span>Scan to try it on your phone</span></a>
</div>
<div class="hero-tabs" role="group" aria-label="Sample event" hidden>${heroTabs}</div>
</div>
<section class="how" aria-labelledby="how-title">
<h2 id="how-title">Guests don’t install anything</h2>
<ol class="steps">${steps}</ol>
</section>
<section class="features" aria-labelledby="features-title">
<h2 id="features-title">Made for the day</h2>
<ul class="feature-rows">${featureRows}</ul>
<p class="more">${MORE_FEATURES}</p>
</section>
<section class="screen-show" aria-labelledby="screen-title">
<h2 id="screen-title">Show it on the venue screen</h2>
<a class="slide-frame" href="/demo" aria-label="Open the sample event">
<img src="/e/demo/photos/${SAMPLE_PHOTOS[0].id}/display" alt="">
<div class="slide-corner"><div class="slide-qr">${qrSvg(sampleLink)}</div><b>${escapeHtml(event.name)}</b></div>
</a>
<p class="slide-note">${SLIDESHOW_TEXT}</p>
</section>
<section class="print" aria-labelledby="print-title">
<h2 id="print-title">Print it, put it on the tables</h2>
<div class="tent" aria-label="Table tent for ${escapeHtml(event.name)}">
<div class="tent-qr">${qrSvg(sampleLink)}</div>
<div class="tent-text">
<h3>${escapeHtml(event.name)}</h3>
<p class="tent-when">${formatEventDate(event.event_date)}</p>
<p class="tent-how">Scan to add your photos, no app needed</p>
<p class="tent-url"><span>Or type</span>${sampleLinkText}</p>
</div>
</div>
<p class="print-note">${PRINT_TEXT}</p>
</section>
<section class="chat" aria-labelledby="chat-title">
<h2 id="chat-title">Better than a group chat</h2>
<ul class="chat-points">${items(CHAT_POINTS)}</ul>
</section>
<section class="trips" aria-labelledby="trips-title">
<h2 id="trips-title">Not just weddings</h2>
<p class="trips-note">A weekend away, a hike or a family get-together works the same way. Turn on Just me to share your own photos: only you can add them, and everyone with the link can view, download, like and comment.</p>
</section>
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">Answers before you ask</h2>
${questions}
</section>
<section class="closing">
<h2>Every photo from the day, in one place.</h2>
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
