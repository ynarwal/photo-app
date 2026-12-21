import type { SampleKind } from "../features/demo";
import type { Currency } from "../features/plans";
import { ALBERT_FONT_PRELOAD, ALUMNI_FONT_PRELOAD, SHARE_ORIGIN, escapeHtml, previewTags, trusted, wordmark } from "../core/html";
import { CLOSING_TITLE, FAQ_TITLE, questions } from "./landing-copy";
import { accessSection } from "./landing-access";
import { NEARBY_SCRIPTS, landingSample } from "./landing-demo";
import { heroScripts, heroSection } from "./landing-hero";
import { guestbookSection, howSection, originalsSection } from "./landing-pictures";
import { photoCheckSection } from "./landing-photo-check";
import { pricingSection } from "./landing-price";
import { revealSection } from "./landing-reveal";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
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
for (const section of document.querySelectorAll(".landing main section")) {
  section.classList.add("fade");
  observer.observe(section);
}
})();
`)}</script>`;

// The bar shows once the headline is gone and hides wherever a button that starts an event is already on screen.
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
observer.observe(document.querySelector(".tent-create"));
})();
`)}</script>`;

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN, kind: SampleKind = "wedding", currency: Currency = "usd"): string {
  const bandLabel = isHost ? "Your events" : "Sign in";
  const bandHref = isHost ? "/host" : "/login";
  const ctaHref = isHost ? "/host" : CREATE_SIGN_IN;
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const sample = landingSample(kind);
  const faq = questions(currency).map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>everyone.camera: one link for everyone’s photos</title>
<meta name="description" content="${LANDING_DESCRIPTION}">
<link rel="canonical" href="${escapeHtml(origin)}/">
${previewTags("everyone.camera: one link for everyone’s photos", LANDING_SUBHEAD)}
${stylesheetLink()}
${ALBERT_FONT_PRELOAD}${ALUMNI_FONT_PRELOAD}
</head>
<body class="landing" data-kind="${kind}">
${heroSection(sample, bandHref, ctaHref, ctaLabel, bandLabel)}
<main>
${howSection(sample)}
${bigScreenSection(sample)}
${tableTentSection(isHost, sample)}
${accessSection(sample)}
${photoCheckSection(sample)}
<div class="twins">
${guestbookSection(sample)}
${originalsSection(sample)}
</div>
${revealSection(sample)}
${pricingSection(isHost, sample, currency)}
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
<div class="questions">${faq}</div>
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : CREATE_SIGN_IN}">Make your event</a><a class="cta ghost" href="${sample.demo}">See the sample first</a></div>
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
