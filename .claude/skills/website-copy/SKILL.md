---
name: website-copy
description: "Use when writing or rewriting the words on a marketing page: the home page, a kind-of-event page, pricing, gift, privacy, terms or the sample event. Covers headlines, ledes, calls to action, FAQ answers, title tags and meta descriptions. Not for in-app labels or error messages."
user-invocable: true
---

# Website content writing

Write copy that a visitor can scan in seconds, understand without effort, and act on. Web readers skim, arrive mid-site from search, and leave quickly, so every page must stand on its own and lead with what matters.

## In this repo

These override the general advice below where they disagree.

- `PRODUCT.md` is the only source of truth for what the product does. Every claim must be true there. If a sentence needs a fact it doesn't state, leave the sentence out.
- The copy lives in `src/pages/landing-copy.ts`. The per-kind words (weddings, trips and so on) are in `KIND_PAGES` there. Edit those constants directly instead of writing a labelled draft for a designer.
- Kind pages must stay structurally identical to `/`, because the hero's kind tabs switch kind without reloading (`docs/landing-plan.md`). Only words may differ per kind.
- Never type a price, guest limit or pack size into copy. Build the sentence from the constants in `src/features/plans` so it can't go stale.
- Every landing page stays under 600 words (`test/landing-words.test.ts`). Adding a sentence usually means cutting one.
- `test/landing-claims.test.ts` and the e2e specs assert exact sentences. When you change a sentence, update its tests in the same change. Never delete or loosen an assertion.
- Headings are sentence case, never all caps, with no small label above them (`DESIGN.md`). Don't use em dashes.
- There is no real proof yet (no testimonials, customer counts or reviews). Don't add placeholders for them to the live site. List what proof would help in the pull request instead.

## 1. Get the brief before writing

You need five things. Take them from the conversation, an existing site, or attached material first; ask only for what is missing, in one short batch.

1. **Page and purpose**: which page, and the one action it should produce (sign up, book a call, buy, enquire).
2. **Audience**: who lands here, what they already know, what problem brought them.
3. **Offer**: what it is, what it does for the reader, and what makes it different from the alternatives.
4. **Proof**: real numbers, customers, testimonials, credentials, guarantees.
5. **Voice**: brand tone, words to use or avoid, an example of copy they like.

If the person wants a draft right away, write it from reasonable assumptions and list those assumptions at the end.

If an existing site or page is given, read it first and match its terminology, product names and tone unless asked to change them.

## 2. Writing rules

- **Lead with the reader's outcome.** The headline says what they get; the subheading says how or for whom. Features follow, each tied to a benefit.
- **One page, one job.** One primary call to action, repeated; at most one secondary action.
- **Be specific.** Replace claims like "powerful", "seamless", "world-class", "innovative" with a fact, a number or an example. If a sentence could sit on a competitor's site unchanged, rewrite it.
- **Write to "you".** Active voice, present tense, plain words. Short sentences; paragraphs of one to three lines.
- **Make it scannable.** Descriptive headings that make sense read alone, front-loaded sentences, bullets for parallel items only.
- **CTAs name the action and its result**: "Start your free trial", "Get a quote in 24 hours". Never "Submit" or "Click here".
- **Handle objections where they arise**: price, effort, risk, trust. Put proof next to the claim it supports.
- **Never invent proof.** No made-up testimonials, customer names, statistics, awards or reviews. Where proof is needed but missing, insert a clearly marked placeholder such as `[TESTIMONIAL: customer result with number]` and flag it.
- **Do not make legal, medical, financial or compliance claims** the person has not supplied.

## 3. Page patterns

Adapt these; drop sections that have no real content.

**Home page**: hero (headline, subheading, primary CTA) → who it is for and the problem → what you offer (3–4 benefits) → proof → how it works (3 steps) → secondary paths to key pages → closing CTA.

**Landing page**: a single offer, no navigation detours. Hero matched to the ad or link that brought the visitor → benefits → proof → objections or FAQ → CTA repeated. Keep the same CTA wording throughout.

**Service or product page**: what it is in one sentence → who it is for → outcomes → what is included or how it works → proof → pricing or next step → FAQ.

**About page**: why the organisation exists and whom it serves → what it believes or does differently → the people → credentials and milestones → CTA. It is about the reader's reason to trust, not a company history.

**Pricing page**: plan names that signal who each is for → what each includes, in the buyer's terms → the recommended plan marked → FAQ on billing, cancellation and guarantees.

**FAQ**: real questions in the customer's words; the answer in the first sentence, detail after.

**Blog or article**: a headline that promises a specific answer → the answer in the opening paragraph → sections with descriptive subheadings → a next step.

## 4. SEO basics

Only when the page is meant to rank, or the person asks.

- One primary search phrase per page, chosen with the person; use it naturally in the title tag, H1, opening paragraph and URL slug. Never stuff keywords.
- **Title tag**: about 50–60 characters, primary phrase near the front, brand at the end.
- **Meta description**: about 140–160 characters, a benefit plus a reason to click.
- One H1 per page; H2 and H3 follow a logical outline.
- Suggest internal links with descriptive anchor text, and alt text for key images.
- Do not quote search volumes or rankings unless you have looked them up.

## 5. Output format

Deliver copy ready to hand to a designer or paste into a CMS:

- Label each section and element: `Hero / H1`, `Subheading`, `Body`, `CTA button`, and so on.
- Give two or three alternatives for the hero headline and the primary CTA, with the recommended one first.
- Include title tag and meta description when the page is public-facing.
- End with a short list: assumptions made, placeholders to fill, and facts to verify.

For multi-page jobs, agree the page list and the core message first, then write page by page, keeping terms, product names and CTAs consistent across pages.

## 6. Check before delivering

- Can a stranger tell within five seconds what this is, who it is for and what to do next?
- Does every heading make sense on its own?
- Is any sentence generic enough to appear on a competitor's site?
- Is every claim backed by something real or marked as a placeholder?
- Is there one clear primary CTA, worded consistently?
- Has filler been cut: throat-clearing openers, "Welcome to our website", repeated points?
- Do spelling and conventions match the audience's region?
