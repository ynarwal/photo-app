# Gift an event

Anyone can buy a photo event as a gift for someone else, such as a parent for a couple's wedding or friends for a birthday. The gifter picks a tier and pays, with no sign-in. The person who gets it is emailed, and once signed in with that address has a credit for one event of that tier. They spend it the way a host spends a pack credit today.

`PRODUCT.md` describes it under Pricing. This doc says how it is built.

## The idea in short

A gift is a pack of one, bought by someone else for someone else's email. It reuses the `pack_credits` table and the "use a prepaid event" flow on the upgrade sheet, so there is still one kind of credit.

```mermaid
flowchart LR
  G[Gifter on /gift] -->|tier, recipient email, name, note| C[Stripe Checkout]
  C -->|signed webhook, kind gift| R[(pack_credits row + gifts row)]
  R --> E[Email to recipient]
  E --> S[Recipient signs in]
  S --> U[Upgrade sheet: use a gifted event]
  U --> P[Event moves to the gift's tier]
```

Giving works like this:

1. The gifter opens `/gift` on the main site, picks a tier ("an event for up to 100 guests, $17.49"), and types the recipient's email, their own name and a short note. A present beside the form shows the name, size and note as they type.
2. They pay on Stripe's hosted Checkout page and type their own email there. The app never pre-fills it. They come back to "Your gift is on its way", where the present opens on what they typed. The browser tab keeps those words for that page, without the email address, and nothing is read from the link.
3. Stripe's signed webhook arrives with `metadata[kind] = "gift"`. The app adds one `pack_credits` row for the recipient's email at the gift's tier, and one `gifts` row with the name and note. A repeated delivery adds nothing, because `(stripe_session_id, number)` is unique.
4. The recipient gets one email: who it's from, the note, the tier, and a sign-in link. If it fails to send, the webhook answers 500, so Stripe delivers it again later and that delivery retries the email. The credit is kept either way, and `gifts.emailed_at` makes sure the email goes out only once.

Spending works like this:

1. A signed-in host with unused credits sees one "use" option per tier they hold that is above the event's plan, such as "Use your gifted event for up to 100 guests". With credits at several tiers, the options are those tiers' own rows in the sheet's list, marked "Use gift" or "Use 1 of 3" where the price would be. When a tier has both a gift and a pack credit, the option offers the gift and using it spends the gift first, so the pack stays refundable for longer. The host home also lists each unused gift: "Aunt Jo gave you an event for up to 100 guests."
2. Using one moves the event to that credit's tier, in the same D1 batch that marks the credit used. That's how pack credits already work, except the tier comes from the credit, not the pack.
3. If the event later outgrows the tier, the host pays the difference through the normal upgrade.

## What changes in the code

The spend in `src/features/plans/queries.ts` takes the tier to spend, not the pack's tier. The upgrade sheet lists the tiers the host holds. The packs page and the "prepaid events left" link on the host home count only credits bought as packs, so a gift never shows as "6 of 5".

One new migration adds a `gifts` table: `stripe_session_id` (unique), `recipient_email`, `from_name`, `note` and `created_at`. The credit itself lives in `pack_credits`, with `buyer_email` holding the recipient's email. The column name is wrong for gifts, but migrations only add.

The webhook parser in `src/features/plans/stripe.ts` gains a third arm in the `Purchase` union, `kind: "gift"`, with the recipient's email, tier, name, note and amount. A gift paid at less than its tier's price is logged and adds no credit. The gifter's name and note travel in Checkout metadata, so nothing is stored before Stripe confirms the payment.

`test/access.test.ts` gets rows for `/gift` and its checkout. Both are open to anyone, and neither shows any event, host or credit. The privacy page says we store the recipient's email and the gifter's name and note. The terms say how a gift is refunded.

## Decided

- An event is paid only by a signed Stripe webhook, or by using a credit that such a webhook added. `CLAUDE.md` says so.
- Gift credits never expire.
- The owner refunds an unused gift by hand in Stripe, on request. There's no automatic 14-day refund like packs have.
- Credit sent to a mistyped email is moved by the owner by hand, on request.
- Only the recipient sees the gifter's name and note. The event page and recap email don't mention the gift.

## Steps

1. Spend a credit at its own tier. The upgrade sheet lists each tier the host holds. Packs work as before.
2. The `/gift` page, its Checkout, the webhook arm, the `gifts` table, the recipient email, and the privacy and terms lines, with an e2e test for the gift page.
3. A line on the landing page: "Give an event as a gift".

## Not planned

Gifting from the event page or by guests: guests are never charged, and gifting stays between the gifter and a host. Credit in dollars, or part-paying a tier from a gift. Gift codes typed in by hand: tying the credit to an email means there's nothing to leak or guess.
