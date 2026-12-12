import { SAMPLE_PHOTOS, sampleEvent } from "../demo";
import { escapeHtml, formatEventDate, photoCount, previewTags, trusted } from "../html";
import { CAMERA_PLUS_ICON } from "../icons";
import { SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { STYLES } from "./styles";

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

const PROMISES = ["Free", "No cap on photos or guests", "No app to install", "No guest sign-up"];

const STEP_TEXTS = [
  "Guests scan the QR code and type their name once.",
  "They tap the shutter and pick photos from their camera roll.",
  "Every photo lands in the grid for everyone to see and download.",
];

const FOR_GUESTS = [
  "Add lots of photos at once. If the signal drops, uploads try again.",
  "iPhone photos open on every phone and laptop.",
  "Like and comment on photos, or see just your own.",
  "Download any photo at full quality, or a zip of the lot.",
  "Find the photos you're in, when the host turns it on.",
  "Take on the host's photo challenges, and each photo is filed in its album.",
  "Leave the hosts a note or a voice message in the guestbook.",
];

const FOR_HOSTS = [
  "A live slideshow for a screen at the venue, with the QR code on it.",
  "Albums, and a Highlights row of photos you pick.",
  "Approve photos before anyone else sees them, if you want to.",
  "A password, or invite-only by email.",
  "A surprise reveal: choose when guests see each other's photos.",
  "A print kit with QR cards, a table tent and a welcome sign, plus ready-made messages to invite guests.",
  "Photo challenges to suggest, and a guestbook you can read and tidy.",
];

const QUESTIONS = [
  ["Is it really free?", "Yes. There's nothing to pay and no cap on photos or guests. Each photo can be up to 25 MB."],
  ["Do guests need an app or an account?", "No. They open the link in their phone's browser and type their name once."],
  ["Who can see the photos?", "Only people with the event's link. You can add a password, or make the event invite-only so each guest gets their own link by email. Nothing is sent to analytics or ad services."],
  ["Do I get the original files?", "Yes. Downloads are the file the guest added. iPhone HEIC photos are saved as full-size JPEGs so they open everywhere."],
  ["How long are photos kept?", "Events and their photos are deleted after 90 days. The host gets a warning email first, with a link to download every photo as a zip, and can extend once."],
  ["Does it take videos?", "No, photos only."],
];

function items(list: string[]): string {
  return list.map((text) => `<li>${text}</li>`).join("");
}

export function landingPage(isHost: boolean): string {
  const bandLabel = isHost ? "Your events" : "Sign in";
  const ctaHref = isHost ? "/host" : "/login";
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const event = sampleEvent();
  const tiles = SAMPLE_PHOTOS.slice(0, PREVIEW_TILE_COUNT)
    .map((photo) => `<figure><img class="thumb loaded" src="/e/demo/photos/${photo.id}/thumb" alt=""></figure>`)
    .join("");
  const miniBand = `<div class="mini-band">${escapeHtml(event.name)}</div>`;
  const miniTile = (index: number, className = "") =>
    `<img class="${className}" src="/e/demo/photos/${SAMPLE_PHOTOS[index].id}/thumb" alt="">`;
  const miniGrid = (cells: string) => `<div class="mini-grid">${cells}</div>`;
  const oldTiles = [1, 2, 3, 4, 5, 6].map((index) => miniTile(index)).join("");
  const screens = [
    `${miniBand}${miniGrid(oldTiles)}<div class="mini-dim"></div>
<div class="mini-sheet"><div class="mini-field">Maya</div><div class="mini-btn">Join</div></div>`,
    `${miniBand}${miniGrid(oldTiles)}<div class="mini-dim"></div>
<div class="mini-sheet"><div class="mini-option">Photo library</div><div class="mini-option">Take photo</div></div>
<div class="mini-shutter"></div>`,
    `${miniBand}${miniGrid(miniTile(0, "landed") + oldTiles)}`,
  ];
  const steps = STEP_TEXTS.map((text, i) => `<li><figure class="mini" role="img" aria-label="${text}">${screens[i]}</figure><p>${text}</p></li>`).join("");
  const questions = QUESTIONS.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos: one link for everyone's photos</title>
<meta name="description" content="${LANDING_SUBHEAD}">
${previewTags("Photos: one link for everyone's photos", LANDING_SUBHEAD)}
${STYLES}
</head>
<body class="landing">
<header class="band">
<div class="brand"><strong>Photos</strong><a href="${ctaHref}">${bandLabel}</a></div>
<div class="hero">
<h1>One link for everyone's photos.</h1>
<p class="lead">Make an event for your wedding, trip or party. Guests scan a QR code and add their photos from their phone.</p>
<div class="ctas"><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="/demo">Try a sample event</a></div>
<ul class="promises">${items(PROMISES)}</ul>
</div>
</header>
<main>
<div class="top">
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
</div>
<section class="how" aria-labelledby="how-title">
<h2 id="how-title">How it works</h2>
<ol class="steps">${steps}</ol>
</section>
<section class="gets">
<div><h2>What guests get</h2><ul>${items(FOR_GUESTS)}</ul></div>
<div><h2>What hosts get</h2><ul>${items(FOR_HOSTS)}</ul></div>
</section>
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">Questions</h2>
${questions}
</section>
<section class="closing">
<h2>Every photo from the day, in one place.</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : "/login"}">Make your event</a><a class="cta ghost" href="/demo">See the sample first</a></div>
</section>
</main>
<footer><small>Looking for an event? Open the link or QR code your host shared.</small></footer>
${COUNTER_SCRIPT}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
