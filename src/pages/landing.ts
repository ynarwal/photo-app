import { KIND_PATHS, SAMPLE_KINDS, type SampleKind } from "../features/demo";
import { FREE_LIMIT, PHOTO_LIMITS, type Currency } from "../features/plans";
import { ALBERT_FONT_PRELOAD, ALUMNI_FONT_PRELOAD, CONTACT_ADDRESS, ICON_LINKS, SHARE_ORIGIN, escapeHtml, formatCount, homeLink, previewTags, safeHtml, trusted, type SafeHtml } from "../core/html";
import { CLOSING_TITLE, FAQ_TITLE, HERO_LEAD, KIND_PAGES, PRICING_GIFT_LINK, PRICING_ONLY_QUESTIONS, questions } from "./landing-copy";
import { accessSection } from "./landing-access";
import { landingSample, say } from "./landing-demo";
import { NearbyScripts } from "./nearby-scripts";
import { heroScripts, heroSection } from "./landing-hero";
import { guestbookSection, originalsSection } from "./landing-pictures";
import { photoCheckSection } from "./landing-photo-check";
import { giftSection, severalEventsSection } from "./landing-offers";
import { pricingSection } from "./landing-price";
import { FAN_CSS } from "./event-fan-styles";
import { OFFER_CSS } from "./offer-styles";
import { PRESENT_CSS } from "./present-styles";
import { revealSection } from "./landing-reveal";
import { howSection } from "./landing-steps";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { marketingStylesheetLinks } from "./stylesheet";
import { bigScreenSection } from "./landing-big-screen";
import { tableTentSection } from "./landing-table-tent";

const LANDING_TITLE = "everyone.camera: one link for everyone’s photos";
const LANDING_DESCRIPTION = `Photo sharing for weddings, trips and parties. Guests scan a QR code and add photos, with no app to install. Free for up to ${FREE_LIMIT} guests and ${formatCount(PHOTO_LIMITS.free)} photos.`;
const LANDING_SUBHEAD = "Make an event for your wedding, trip or party. Guests scan a QR code and add their photos. No app, no sign-up for guests.";

export type LandingShown = "home" | SampleKind;

function headFor(shown: LandingShown): { path: string; title: string; description: string; preview: string; lead: string } {
  if (shown === "home") return { path: "/", title: LANDING_TITLE, description: LANDING_DESCRIPTION, preview: LANDING_SUBHEAD, lead: HERO_LEAD };
  const { title, description, lead } = KIND_PAGES[shown];
  return { path: KIND_PATHS[shown], title, description, preview: description, lead };
}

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

export function siteFooter(demoHref: string): SafeHtml {
  const kinds = SAMPLE_KINDS.map((kind) => safeHtml`<a href="${escapeHtml(KIND_PATHS[kind])}">${escapeHtml(KIND_PAGES[kind].link)}</a>`).reduce((all, link) => safeHtml`${all}${link}`);
  return safeHtml`<footer>${homeLink()}${kinds}<a href="/pricing">Pricing</a><a href="/gift">${escapeHtml(PRICING_GIFT_LINK)}</a><a href="/organisers">For organisers</a><a href="${escapeHtml(demoHref)}">Sample event</a><a href="/feedback">Feedback</a><a href="mailto:${escapeHtml(CONTACT_ADDRESS)}">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>Looking for an event? Open your host’s link or QR code.</small></footer>`;
}

export function landingPage(isHost: boolean, origin = SHARE_ORIGIN, shown: LandingShown = "home", currency: Currency = "usd"): string {
  const kind = shown === "home" ? "wedding" : shown;
  const head = headFor(shown);
  const ctaHref = isHost ? "/host" : CREATE_SIGN_IN;
  const ctaLabel = isHost ? "Your events" : "Create an event";
  const sample = landingSample(kind);
  const [first = "", ...rest] = questions(currency).filter(([q = ""]) => !PRICING_ONLY_QUESTIONS.includes(q)).map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`);
  const kindQuestions = KIND_PAGES[kind].questions.map((_, i) => `<details><summary>${say(sample, `question-${i}`)}</summary>${say(sample, `answer-${i}`, "p")}</details>`);
  const faq = [first, ...kindQuestions, ...rest].join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${head.title}</title>
${ICON_LINKS}
<meta name="description" content="${head.description}">
<link rel="canonical" href="${escapeHtml(origin)}${head.path}">
${previewTags(head.title, head.preview)}
${marketingStylesheetLinks()}
<style>${OFFER_CSS}${PRESENT_CSS}${FAN_CSS}</style>
${ALBERT_FONT_PRELOAD}${ALUMNI_FONT_PRELOAD}
</head>
<body class="landing" data-kind="${kind}">
${heroSection(sample, head.lead, isHost, ctaHref, ctaLabel)}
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
${pricingSection(sample, currency)}
${giftSection(sample)}
${severalEventsSection()}
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
<div class="questions">${faq}</div>
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : CREATE_SIGN_IN}">Create an event</a><a class="cta ghost" href="${sample.demo}">Try the sample</a></div>
</section>
</main>
<div class="sticky-bar" hidden><a class="cta" href="${ctaHref}">${ctaLabel}</a><a class="cta ghost" href="${sample.demo}">Try the sample</a></div>
${siteFooter(sample.demo)}
${heroScripts()}
${NearbyScripts()}
${FADE_SCRIPT}
${STICKY_BAR_SCRIPT}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
