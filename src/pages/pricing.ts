import { ALBERT_FONT_PRELOAD, ALUMNI_FONT_PRELOAD, ICON_LINKS, SHARE_ORIGIN, escapeHtml, homeLink, photoCount, previewTags } from "../core/html";
import { demoPath } from "../features/demo";
import { packOffer, priceList, type Currency } from "../features/plans";
import { siteFooter } from "./landing";
import { CLOSING_TITLE, FAQ_TITLE, PRICING_COMPARISON, PRICING_GIFT_LINK, PRICING_PAGE_GIFT_TEXT, PRICING_GIFT_TITLE, PRICING_MORE, PRICING_NOTE, PRICING_KEPT, PRICING_OVER, PRICING_PACK_LINK, PRICING_PACK_TITLE, PRICING_PAGE_TITLE, PRICING_QUESTIONS, PRICING_PAGE_TEXT, PRICING_TITLE, pricingDescription, questions } from "./landing-copy";
import { packsHref } from "./landing-price";
import { CREATE_SIGN_IN, SIGNIN_SCRIPT, SIGNIN_SHEET } from "./signin-sheet";
import { stylesheetLink } from "./stylesheet";

export function pricingPage(isHost: boolean, origin = SHARE_ORIGIN, currency: Currency = "usd"): string {
  const demo = demoPath("wedding");
  const description = pricingDescription(currency);
  const prices = priceList(currency).map((tier) => `<li><span class="title">Up to ${tier.guests} guests</span><span class="price">${tier.label}</span><span class="photos">${photoCount(tier.photos)}</span></li>`).join("");
  const faq = questions(currency).filter(([q = ""]) => PRICING_QUESTIONS.includes(q)).map(([q, a]) => `<details open><summary>${q}</summary><p>${a}</p></details>`).join("");
  const cell = (value: string) => `<td${value === "No" ? ' class="no"' : ""}>${value}</td>`;
  const comparison = PRICING_COMPARISON.map(({ feature, free, paid }) => `<tr><th scope="row">${feature}</th>${cell(free)}${cell(paid)}</tr>`).join("");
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
${stylesheetLink()}
${ALBERT_FONT_PRELOAD}${ALUMNI_FONT_PRELOAD}
</head>
<body class="landing">
<header class="band"><div class="brand">${homeLink()}<a href="${isHost ? "/host" : "/login"}">${isHost ? "Your events" : "Sign in"}</a></div></header>
<main>
<section class="pricing-page" aria-labelledby="pricing-title">
<h1 id="pricing-title">${PRICING_TITLE}</h1>
<p class="lede">${PRICING_PAGE_TEXT}</p>
<div class="price-column">
<ul class="price-list">${prices}</ul>
<div class="price-pack"><p class="price-over">${PRICING_OVER}</p><p class="price-note">${PRICING_NOTE}</p></div>
<div class="price-pack"><h2>${PRICING_MORE}</h2><table class="price-compare"><thead><tr><th scope="col">Feature</th><th scope="col">Free</th><th scope="col">Paid</th></tr></thead><tbody>${comparison}</tbody></table><p class="price-note">${PRICING_KEPT}</p></div>
<div class="price-pack"><h2>${PRICING_PACK_TITLE}</h2><p>${packOffer(currency)}</p><a href="${packsHref(isHost)}">${PRICING_PACK_LINK}</a></div>
<div class="price-pack"><h2>${PRICING_GIFT_TITLE}</h2><p>${PRICING_PAGE_GIFT_TEXT}</p><a href="/gift">${PRICING_GIFT_LINK}</a></div>
</div>
</section>
<section class="faq" aria-labelledby="faq-title">
<h2 id="faq-title">${FAQ_TITLE}</h2>
<div class="questions">${faq}</div>
</section>
<section class="closing">
<h2>${CLOSING_TITLE}</h2>
<div class="ctas"><a class="cta" href="${isHost ? "/host/new" : CREATE_SIGN_IN}">Create an event</a><a class="cta ghost" href="${demo}">Try the sample</a></div>
</section>
</main>
${siteFooter(demo)}
${isHost ? "" : SIGNIN_SHEET + SIGNIN_SCRIPT}
</body>
</html>`;
}
