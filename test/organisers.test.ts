import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { DAY_MS, PAID_EVENT_LIFETIME_MS } from "../src/core/event";
import { hashToken } from "../src/core/host-session";
import { SHARE_ORIGIN } from "../src/core/html";
import { packCost, PACK_COUNTS } from "../src/features/plans/packs";
import { PACK_REFUND_DAYS, PAID_TIERS, price, type Currency } from "../src/features/plans/tiers";
import { PRIVACY_CONTACT } from "../src/pages/privacy";

const HOST = "session=organiser-session";

async function pageFrom(country: "US" | "DE" | "GB" | "AU" = "US", cookie = ""): Promise<string> {
  const cf: CfProperties = { country };
  const response = await exports.default.fetch(new Request("https://example.com/organisers", { headers: { cookie }, cf }));
  expect(response.status).toBe(200);
  return response.text();
}

function sectionOf(page: string, name: string): string {
  const start = page.search(new RegExp(`<section class="${name}[ "]`));
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</section>", start));
}

const wordsOf = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

async function signIn() {
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, 'organiser@example.com', ?)").bind(await hashToken("organiser-session"), Date.now() + 60_000).run();
}

describe("packs on the organisers page", () => {
  it.each<["US" | "DE" | "GB" | "AU", Currency]>([["US", "usd"], ["DE", "eur"], ["GB", "gbp"], ["AU", "aud"]])("prices every pack from %s as the packs page does", async (country, currency) => {
    const packs = wordsOf(sectionOf(await pageFrom(country), "packs"));
    for (const events of PACK_COUNTS) {
      for (const tier of PAID_TIERS) {
        const { each, total, saved } = packCost({ events, tier }, currency);
        expect(packs).toContain(`${price(total, currency)} once. That’s ${price(each, currency)} an event, and you save ${price(saved, currency)}.`);
      }
    }
  });

  it("sends a visitor's choice through sign-in, and a signed-in host straight to payment", async () => {
    expect(sectionOf(await pageFrom(), "packs")).toContain('<form method="get" action="/host/packs" class="picker">');
    await signIn();
    const packs = sectionOf(await pageFrom("GB", HOST), "packs");
    expect(packs).toContain('<form method="post" action="/host/packs" class="picker">');
    expect(packs).toContain('<input type="hidden" name="currency" value="gbp"');
  });

  it("says how long a paid event is kept, as the event itself does", async () => {
    expect(PAID_EVENT_LIFETIME_MS / DAY_MS).toBe(365);
    expect(wordsOf(sectionOf(await pageFrom(), "packs"))).toContain("Each has every paid feature and is kept for a year.");
  });

  it("says when a pack can be refunded and that it never expires", async () => {
    expect(wordsOf(sectionOf(await pageFrom(), "packs"))).toContain(`Unused events never expire. Changed your mind? Get a full refund within ${PACK_REFUND_DAYS} days if you haven’t used any.`);
  });
});

describe("the company version on the organisers page", () => {
  it("asks people to email us, and names no price", async () => {
    const company = sectionOf(await pageFrom(), "company");
    expect(company).toContain(`<a class="offer-act" href="mailto:${PRIVACY_CONTACT}?subject=White%20label%20for%20our%20company">Email us about white label</a>`);
    expect(wordsOf(company)).not.toMatch(/[$€£]\s?\d|free/i);
    expect(wordsOf(company)).toContain("We set it up for you. Events cost the same.");
  });

  it("tries on made-up companies only, each with a rule that shows its name and address without a script", async () => {
    const page = await pageFrom();
    const company = sectionOf(page, "company");
    const looks = [...company.matchAll(/name="look" value="(\w+)"/g)].map(([, id]) => id);
    expect(looks).toHaveLength(3);
    for (const id of looks) {
      expect(page).toContain(`.company:has(input[value="${id}"]:checked) .worn.of-${id} { display: block; }`);
      expect(company).toMatch(new RegExp(`<span class="worn of-${id}">photos\\.[a-z]+\\.example</span>`));
    }
    const tiles = [...company.matchAll(/<img src="([^"]+)"/g)].map(([, src]) => src);
    expect(new Set(tiles).size).toBe(9);
    expect(company.match(/ checked/g)).toHaveLength(1);
    expect(company).not.toContain("data-nearby-script");
  });
});

it("has its own title, description, address and link preview", async () => {
  const page = await pageFrom();
  const title = "For planners, venues and companies: everyone.camera";
  expect(page).toContain(`<title>${title}</title>`);
  expect(page).toContain('<meta name="description" content="Event photo sharing for planners, venues and companies. Buy 3 or more events at once and save 10% to 30%. Guests add photos with no app to install.">');
  expect(page).toContain(`<link rel="canonical" href="${SHARE_ORIGIN}/organisers">`);
  expect(page).toContain(`<meta property="og:title" content="${title}">`);
  expect([...page.matchAll(/<h1[ >]/g)]).toHaveLength(1);
});
