# Local currencies

Visitors in the UK, the eurozone and Australia see prices in pounds, euros and Australian dollars, and Stripe Checkout charges them in that currency. Everyone else keeps seeing and paying US dollars. Today every price, and every Checkout session, is in US dollars.

`PRODUCT.md` lists the prices under Pricing. This doc says how it is built. Languages come after this and are not covered here.

## The idea in short

Each tier gets one price per currency, written out by hand rather than converted, so the numbers stay round. A pack's price is worked out from its tier's price in that currency, in `src/features/plans/packs.ts`. The visitor's country, from Cloudflare's `request.cf.country`, picks the currency. That is free, needs no new binding and calls no outside host. The page that shows a price also puts the currency in the form it posts, so Checkout charges exactly what the visitor saw.

```mermaid
flowchart LR
  V[Visitor] -->|cf.country| P[Page picks currency]
  P -->|prices in that currency, currency in the form| F[Upgrade, pack or gift form]
  F --> C[Stripe Checkout in that currency]
  C -->|signed webhook with currency and amount_total| W[Webhook checks the amount in that currency]
  W --> R[(payments row with currency)]
```

The country rule is a pure function, `currencyFor(country)`. `GB` gives `gbp` and `AU` gives `aud`. These give `eur`: the 21 eurozone members (`AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK`, Bulgaria having joined in January 2026) and the places that use the euro without being members (`AD MC SM VA ME XK`). Anything else, including no country at all, gives `usd`.

A currency is a literal type, `"usd" | "gbp" | "eur" | "aud"`, parsed once from the form or from Stripe's webhook. A value outside the four is refused, never treated as US dollars.

Upgrading a paid event charges the difference between the two tiers' prices in the currency of the new payment. A host who paid £5.99 for 50 guests in London and upgrades to over 50 from New York pays $22.99 − $7.49. Credits from packs and gifts belong to a tier, not an amount, so they work the same whatever currency bought them. A pack refund goes back through Stripe in the currency it was paid in.

## Pull requests, in order

The webhook learns about currencies before anything is charged in one, so no payment is ever misread.

1. **Prices per currency, no change in behaviour.** In `src/features/plans/tiers.ts`, give each tier and the pack a price in each of the four currencies, add the `Currency` type, `currencyFor(country)` and a `price(amount, currency)` that writes `£1.99`, `€2.29`, `A$3.99` or `$2.49`. Every caller still passes `usd`. Unit tests cover the country rule, the formatting and a check that each currency's pack still saves money against five single events.

2. **The webhook reads the currency.** `parsePurchase` in `src/features/plans/stripe.ts` reads `session.currency` and refuses one it doesn't know. The checks in `src/features/plans/routes.ts` compare `amount_total` with the price in that currency. This matters most for gifts: `applyGift` refuses a gift that paid less than the tier's US dollar price, so a £17.99 gift would add no credit today. A new migration adds `currency TEXT NOT NULL DEFAULT 'usd'` to `payments`, and the upgrade stores it. The log lines print the amount with its currency.

3. **Show and charge local prices.** The landing page price list and pack offer, the upgrade sheet, the packs page and the gift page read the country, show that currency's prices and post the currency with the form. `openCheckout` takes the currency and sends it as `line_items[0][price_data][currency]`. `PRICE_LIST`, `PACK_OFFER` and the "from" price in `src/pages/landing-copy.ts` become functions of the currency instead of constants. Unit tests send requests with `cf: { country: "GB" }` and the others and check the page and the Checkout call. Don't count on the country under `wrangler dev`: miniflare fills `request.cf` by looking up the machine's real location, and only falls back to `US` when that lookup fails. The e2e specs stay as they are: GitHub's runners are in the US, so they see US dollars, and their `$` assertions hold.

## Things to watch

No page that shows a price is cached in public: the landing page, upgrade sheet, packs and gift pages send no public `cache-control`, and nothing in `public/` has a price in it. Keep it that way, because a cached page would show one country's prices to another.

Stripe charges in all four currencies. When a payment's currency differs from the account's payout currency, Stripe converts it and takes a fee. Check the account's payout currency in the dashboard and the fee on Stripe's pricing page.

Not decided: whether the local prices include VAT or GST. Selling to people in the UK, the EU and Australia can bring tax duties, and Stripe's Managed Payments, which would handle them, is turned off. That is the owner's call, not the factory's.

Out of scope for now: letting a visitor pick a different currency by hand, more currencies, and translated pages.
