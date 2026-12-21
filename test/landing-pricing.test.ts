import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { PACK, PAID_TIERS } from "../src/features/plans/tiers";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

const ORIGIN = "https://example.com";
const TIER_ROW = /<span class="title">Up to (\d+) guests<\/span><span class="price">([^<]+)<\/span>/g;

function tiers(html: string): string[][] {
  return [...html.matchAll(TIER_ROW)].map((m) => [m[1]!, m[2]!]);
}

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function freeEventPage(): Promise<string> {
  const email = "pricing-compare@example.com";
  const token = `tok-pricing-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  const cookie = `session=${token}`;
  await exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Pricing party", date: "2099-08-01" }),
  });
  const row = await env.DB.prepare("SELECT id FROM events WHERE host_email = ?").bind(email).first<{ id: number }>();
  return (await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}`, { headers: { cookie } })).text();
}

describe("landing price list", () => {
  it("lists every tier with its price, and says small events are free and bigger ones pay once", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/`)).text();
    const section = page.slice(page.indexOf('class="pricing"'), page.indexOf('class="faq"'));
    expect(tiers(section)).toEqual([
      ["10", "Free"],
      ["25", "$2.49"],
      ["50", "$7.49"],
      ["100", "$17.49"],
      ["250", "$44.99"],
      ["500", "$69.99"],
    ]);
    expect(page).toContain("free for small events, pay once for bigger ones.");
    expect(section).toContain("No subscription");
    expect(section).toContain("A guest counts once they add a photo or a guestbook note. Just looking never counts.");
    expect(page).not.toContain("free to start");
    expect(section).toContain('<a class="price-all" href="/pricing">See full pricing</a>');
  });

  it("offers a pack at the price Checkout charges, and links to the page that sells it", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/`)).text();
    const section = page.slice(page.indexOf('class="pricing"'), page.indexOf('class="faq"'));
    const pricing = await (await exports.default.fetch(`${ORIGIN}/pricing`)).text();
    const single = PAID_TIERS.find((tier) => tier.plan === PACK.tier.plan)!;
    const saved = ((PACK.events * single.prices.usd - PACK.prices.usd) / 100).toFixed(2);
    expect(pricing).toContain(`${PACK.events} events for up to ${single.guests} guests each cost $${PACK.prices.usd / 100}, paid once. You save $${saved}.`);
    expect(section).toContain('<a href="/login?next=/host/packs">See event packs</a>');
    expect(pricing).toContain('<a href="/login?next=/host/packs">See event packs</a>');
    expect(landingPage(true)).toContain('<a href="/host/packs">See event packs</a>');
    const signedOut = await exports.default.fetch(`${ORIGIN}/host/packs`, { redirect: "manual" });
    expect(signedOut.headers.get("location")).toBe(`${ORIGIN}/login?next=${encodeURIComponent("/host/packs")}`);
  });

  it("offers gifting an event and links to the page where anyone can buy one", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/`)).text();
    const section = page.slice(page.indexOf('class="pricing"'), page.indexOf('class="faq"'));
    expect(section).toContain('<div class="price-pack"><h3>Paying for someone else’s event?</h3><a href="/gift">Give an event</a></div>');
    expect(LANDING_CSS).toContain(".landing .price-pack + .price-pack { margin-top: var(--space-sm); }");
    const gift = await exports.default.fetch(`${ORIGIN}/gift`, { redirect: "manual" });
    expect(gift.status).toBe(200);
  });

  it("shows the same paid prices as a free event's upgrade sheet", async () => {
    const landing = await (await exports.default.fetch(`${ORIGIN}/`)).text();
    const host = await freeEventPage();
    const sheet = host.slice(host.indexOf('id="upgrade-sheet"'));
    const paidOnLanding = tiers(landing).filter(([, label]) => label !== "Free");
    expect(tiers(sheet).length).toBe(5);
    expect(tiers(sheet)).toEqual(paidOnLanding);
  });
});
