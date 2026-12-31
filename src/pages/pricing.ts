import { clientScriptUrl } from "../core/client-scripts";
import { ALBERT_FONT_PRELOAD, ALUMNI_FONT_PRELOAD, ICON_LINKS, SHARE_ORIGIN, escapeHtml, previewTags } from "../core/html";
import { demoPath, photoAt } from "../features/demo";
import { guestCount, type Currency } from "../features/plans";
import { siteFooter } from "./landing";
import { CLOSING_TITLE, FAQ_TITLE, PRICING_GIFT_LINK, PRICING_TITLE, questions } from "./landing-copy";
import { landingSample } from "./landing-demo";
import { NearbyScripts } from "./nearby-scripts";
import { packsHref } from "./landing-price";
import { PRICING_EVERY_EVENT, PRICING_GIFT_TITLE, PRICING_INCLUDES_TITLE, PRICING_NOTES, PRICING_PACK, PRICING_PAGE_GIFT_TEXT, PRICING_PAGE_TEXT, PRICING_PAGE_TITLE, PRICING_PAID_EVENTS, PRICING_QUESTION, PRICING_QUESTIONS, PRICING_START, paidEventFeatures, priceSizes, pricingDescription, type PriceSize } from "./pricing-copy";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { siteBar } from "./site-menu";
import { marketingStylesheetLinks } from "./stylesheet";

function samplePhotos(): string {
  const sample = landingSample("wedding");
  return sample.photos.map((_, i) => photoAt(sample, `${i}/thumb`)).join(" ");
}

function readout({ guests, label, isFree, facts: [who, room] }: PriceSize): string {
  return `<div class="read" data-size="${guests}"><p class="size-price">${label}${isFree ? "" : " <span>once</span>"}</p><p class="size-facts"><span>${who}</span> <span>${room}</span></p></div>`;
}

function sizeCard({ guests, label, isFree }: PriceSize, place: number): string {
  const count = guestCount(guests).replace(/\d+/, "<b>$&</b>");
  return `<label class="size" style="--place:${place}"><input type="radio" name="size" value="${guests}"${isFree ? " checked" : ""}><span class="size-card"><span class="who">${count} guests</span> <span class="cost">${label}</span></span></label>`;
}

function sizesSection(currency: Currency, createHref: string): string {
  const sizes = priceSizes(currency);
  return `<section class="price-sizes" aria-labelledby="pricing-title" data-nearby-script="${clientScriptUrl("price-sizes")}">
<div class="say"><h1 id="pricing-title">${PRICING_TITLE}</h1>
<p class="lede">${PRICING_PAGE_TEXT}</p></div>
<div class="photo-sheet" data-needs-script hidden><canvas aria-hidden="true" data-photos="${samplePhotos()}"></canvas></div>
<div class="answer">
<div class="readout">${sizes.map(readout).join("")}</div>
<p class="settled-size" role="status"></p>
<div class="start"><a class="cta" href="${createHref}">Create an event</a><p>${PRICING_START.map((sentence) => `<span>${sentence}</span>`).join(" ")}</p></div>
</div>
<fieldset class="sizes"><legend>${PRICING_QUESTION}</legend>
<div class="size-row" style="--last:${sizes.length - 1}">${sizes.map(sizeCard).join("")}</div></fieldset>
</section>`;
}

function includesSection(hasPhotoLocations: boolean): string {
  const every = PRICING_EVERY_EVENT.features.map((feature) => `<li>${feature}</li>`).join("");
  const paid = paidEventFeatures(hasPhotoLocations).map(({ name, text }) => `<li><b>${name}</b> <span>${text}</span></li>`).join("");
  const notes = PRICING_NOTES.map(({ question, answer }) => `<p><b>${question}</b> ${answer}</p>`).join("");
  return `<section class="price-includes" aria-labelledby="includes-title">
<h2 id="includes-title">${PRICING_INCLUDES_TITLE}</h2>
<div class="panels">
<div class="every-event"><h3>${PRICING_EVERY_EVENT.title}</h3><ul>${every}</ul></div>
<div class="paid-events"><h3>${PRICING_PAID_EVENTS.title}</h3><ul>${paid}</ul></div>
</div>
<div class="notes">${notes}</div>
</section>`;
}

function offersSection(isHost: boolean): string {
  const pack = PRICING_PACK;
  return `<section class="price-offers" aria-label="Packs and gifts">
<div class="offer"><h2>${pack.title}</h2><p class="offer-price">${pack.discount} <span>${pack.from}</span></p><p>${pack.text}</p><a href="${packsHref(isHost)}">${pack.link}</a></div>
<div class="offer"><h2>${PRICING_GIFT_TITLE}</h2><p>${PRICING_PAGE_GIFT_TEXT}</p><a href="/gift">${PRICING_GIFT_LINK}</a></div>
</section>`;
}

export function pricingPage(isHost: boolean, origin = SHARE_ORIGIN, currency: Currency = "usd", hasPhotoLocations = false): string {
  const demo = demoPath("wedding");
  const createHref = isHost ? "/host/new" : CREATE_SIGN_IN;
  const description = pricingDescription(currency);
  const faq = questions(currency).filter(([q = ""]) => PRICING_QUESTIONS.includes(q)).map(([q, a]) => `<details open><summary>${q}</summary><p>${a}</p></details>`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${PRICING_PAGE_TITLE}</title>
${ICON_LINKS}
<meta name="description" content="${description}">
<link rel="canonical" href="${escapeHtml(origin)}/pricing">
${previewTags(PRICING_PAGE_TITLE, description)}
${marketingStylesheetLinks()}
${ALBERT_FONT_PRELOAD}${ALUMNI_FONT_PRELOAD}
</head>
<body class="landing">
<header class="band">${siteBar({ isHost, current: "/pricing" })}</header>
<main>
${sizesSection(currency, createHref)}
${includesSection(hasPhotoLocations)}
${offersSection(isHost)}
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
<div class="questions">${faq}</div>
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${createHref}">Create an event</a><a class="cta ghost" href="${demo}">Try the sample</a></div>
</section>
</main>
${siteFooter(demo)}
${NearbyScripts()}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
