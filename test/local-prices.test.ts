import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_local";
const LANDING_ROW = /<span class="title">(\d+) guests<\/span><span class="price">([^<]+)<\/span>/g;
const UPGRADE_ROW = /<span class="title">Up to (\d+) guests<\/span><span class="price">([^<]+)<\/span>/g;
const GIFT_TIER_ROW = /name="tier" value="guests_\d+"[^>]* aria-label="Up to (\d+) guests, ([^"]+)"/g;

type Country = "GB" | "DE" | "AU" | "JP";

let count = 0;

afterEach(() => vi.restoreAllMocks());

function visit(path: string, country: Country | null, init: RequestInit = {}) {
  const cf: CfProperties = country ? { country } : {};
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { redirect: "manual", ...init, cf }));
}

function postForm(path: string, country: Country | null, fields: Record<string, string>, cookie = "") {
  return visit(path, country, { method: "POST", headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
}

function rows(html: string, pattern: RegExp): string[][] {
  return [...html.matchAll(pattern)].map((m) => [m[1]!, m[2]!]);
}

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-local-${++count}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function createEvent(email: string, plan = "free") {
  const cookie = await signIn(email);
  const created = await postForm("/host", null, { name: "Local party", date: "2099-08-01" }, cookie);
  expect(created.status).toBe(303);
  const row = await env.DB.prepare("SELECT id FROM events WHERE host_email = ?").bind(email).first<{ id: number }>();
  await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, row!.id).run();
  return { id: row!.id, cookie };
}

function stubStripe() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "cs_test_local", url: CHECKOUT_URL }));
}

function chargedIn(spy: ReturnType<typeof stubStripe>) {
  expect(spy).toHaveBeenCalledTimes(1);
  const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
  return { currency: sent.get("line_items[0][price_data][currency]"), amount: sent.get("line_items[0][price_data][unit_amount]") };
}

const LANDING = [
  {
    country: "GB",
    tiers: ["£1.99", "£5.99", "£13.99", "£34.99", "£54.99"],
    pack: "£55.95</b> <span>once. That’s £11.19 an event",
  },
  {
    country: "DE",
    tiers: ["€2.29", "€6.49", "€14.99", "€38.99", "€59.99"],
    pack: "€59.95</b> <span>once. That’s €11.99 an event",
  },
  {
    country: "AU",
    tiers: ["A$3.99", "A$11.49", "A$26.99", "A$69.99", "A$107.99"],
    pack: "A$107.95</b> <span>once. That’s A$21.59 an event",
  },
] as const;

describe("the landing page in the visitor's currency", () => {
  it.each(LANDING)("lists every tier, a pack and the FAQ's lowest price in the local currency in $country", async ({ country, tiers, pack }) => {
    const res = await visit("/", country);
    const page = await res.text();
    const section = page.slice(page.indexOf('class="pricing"'), page.indexOf('class="faq"'));
    expect(rows(section, LANDING_ROW)).toEqual([["10", "Free"], ...[25, 50, 100, 250, 500].map((guests, i) => [String(guests), tiers[i]])]);
    const cookie = await signIn(`local-pack-${country}@example.com`);
    expect(await (await visit("/host/packs", country, { headers: { cookie } })).text()).toContain(pack);
    expect(await (await visit("/pricing", country)).text()).toContain("10% to 30% off <span>from 3 events</span>");
    expect(page).toContain(`a bigger event pays once, from ${tiers[0]}, with no subscription`);
    expect(res.headers.get("cache-control") ?? "").not.toContain("public");
  });

  it("keeps US dollars for a country with no local currency", async () => {
    const page = await (await visit("/", "JP")).text();
    expect(rows(page, LANDING_ROW)[1]).toEqual(["25", "$2.49"]);
    const cookie = await signIn("local-pack-jp@example.com");
    expect(await (await visit("/host/packs", "JP", { headers: { cookie } })).text()).toContain("$69.95</b> <span>once. That’s $13.99 an event, and you save $17.50.");
  });
});

describe("the upgrade sheet in the visitor's currency", () => {
  it("shows a free event's tiers in pounds and posts the currency with each tier", async () => {
    const { id, cookie } = await createEvent("local-free@example.com");
    const page = await (await visit(`/host/events/${id}`, "GB", { headers: { cookie } })).text();
    expect(rows(page, UPGRADE_ROW)).toEqual([
      ["25", "£1.99"],
      ["50", "£5.99"],
      ["100", "£13.99"],
      ["250", "£34.99"],
      ["500", "£54.99"],
    ]);
    expect(page).toContain('<span class="value">From £1.99</span>');
    expect(page.match(/<input type="hidden" name="currency" value="gbp">/g)).toHaveLength(5);
  });

  it("charges a paid event the difference between the tiers in the local currency", async () => {
    const { id, cookie } = await createEvent("local-paid@example.com", "guests_100");
    const page = await (await visit(`/host/events/${id}`, "AU", { headers: { cookie } })).text();
    expect(rows(page, UPGRADE_ROW)).toEqual([
      ["250", "A$43.00"],
      ["500", "A$81.00"],
    ]);
    expect(page).toContain('<span class="value">From A$43.00</span>');
  });
});

describe("upgrading through Checkout in the visitor's currency", () => {
  it("charges the price the page showed, in the currency it posted", async () => {
    const { id, cookie } = await createEvent("local-upgrade@example.com");
    const spy = stubStripe();
    const res = await postForm(`/host/events/${id}/upgrade`, "GB", { tier: "guests_100", currency: "gbp" }, cookie);
    expect(res.status).toBe(303);
    expect(chargedIn(spy)).toEqual({ currency: "gbp", amount: "1399" });
  });

  it("charges the posted currency even when the request comes from another country", async () => {
    const { id, cookie } = await createEvent("local-upgrade-eur@example.com");
    const spy = stubStripe();
    await postForm(`/host/events/${id}/upgrade`, "GB", { tier: "guests_100", currency: "eur" }, cookie);
    expect(chargedIn(spy)).toEqual({ currency: "eur", amount: "1499" });
  });

  it("charges a form from before local prices in the currency of the visitor's country", async () => {
    const { id, cookie } = await createEvent("local-upgrade-old@example.com", "guests_100");
    const spy = stubStripe();
    await postForm(`/host/events/${id}/upgrade`, "GB", { tier: "guests_250" }, cookie);
    expect(chargedIn(spy)).toEqual({ currency: "gbp", amount: "2100" });
  });

  it("refuses an unknown currency without calling Stripe", async () => {
    const { id, cookie } = await createEvent("local-upgrade-bad@example.com");
    const spy = stubStripe();
    for (const currency of ["jpy", "USD", ""]) {
      const res = await postForm(`/host/events/${id}/upgrade`, "GB", { tier: "guests_100", currency }, cookie);
      expect(res.status, currency).toBe(400);
    }
    expect(spy).toHaveBeenCalledTimes(0);
  });
});

describe("packs in the visitor's currency", () => {
  it("shows the pack's price and saving in euros, and posts the currency", async () => {
    const cookie = await signIn("local-packs-page@example.com");
    const page = await (await visit("/host/packs", "DE", { headers: { cookie } })).text();
    expect(page).toContain("<b>€155.95</b> <span>once. That’s €31.19 an event, and you save €39.00.</span>");
    expect(page).not.toContain("$");
    expect(page).toContain('<input type="hidden" name="currency" value="eur">');
  });

  it("charges the pack in the posted currency, or the country's when none is posted", async () => {
    const cookie = await signIn("local-pack@example.com");
    const posted = stubStripe();
    await postForm("/host/packs", "GB", { currency: "aud", events: "5", tier: "guests_250" }, cookie);
    expect(chargedIn(posted)).toEqual({ currency: "aud", amount: "27995" });
    vi.restoreAllMocks();
    const old = stubStripe();
    await postForm("/host/packs", "GB", { events: "5", tier: "guests_250" }, cookie);
    expect(chargedIn(old)).toEqual({ currency: "gbp", amount: "13995" });
  });

  it("refuses a pack in an unknown currency without calling Stripe", async () => {
    const cookie = await signIn("local-pack-bad@example.com");
    const spy = stubStripe();
    const res = await postForm("/host/packs", "GB", { currency: "chf", events: "5", tier: "guests_250" }, cookie);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("in that currency");
    expect(spy).toHaveBeenCalledTimes(0);
  });
});

describe("gifts in the visitor's currency", () => {
  const GIFT = { tier: "guests_100", email: "couple@example.com", from_name: "Mum", note: "" };

  it("shows each tier in Australian dollars and posts the currency", async () => {
    const page = await (await visit("/gift", "AU")).text();
    expect(rows(page, GIFT_TIER_ROW)).toEqual([
      ["25", "A$3.99"],
      ["50", "A$11.49"],
      ["100", "A$26.99"],
      ["250", "A$69.99"],
      ["500", "A$107.99"],
    ]);
    expect(page).toContain('<input type="hidden" name="currency" value="aud">');
  });

  it("charges the tier in the posted currency, or the country's when none is posted", async () => {
    const posted = stubStripe();
    expect((await postForm("/gift", "GB", { ...GIFT, currency: "eur" })).status).toBe(303);
    expect(chargedIn(posted)).toEqual({ currency: "eur", amount: "1499" });
    vi.restoreAllMocks();
    const old = stubStripe();
    await postForm("/gift", "GB", GIFT);
    expect(chargedIn(old)).toEqual({ currency: "gbp", amount: "1399" });
  });

  it("shows a refused gift again in the currency it was posted in", async () => {
    const spy = stubStripe();
    const res = await postForm("/gift", "GB", { ...GIFT, email: "not-an-email", currency: "eur" });
    expect(res.status).toBe(400);
    const page = await res.text();
    expect(rows(page, GIFT_TIER_ROW)[0]).toEqual(["25", "€2.29"]);
    expect(page).toContain('<input type="hidden" name="currency" value="eur">');
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it("refuses a gift in an unknown currency without calling Stripe", async () => {
    const spy = stubStripe();
    const res = await postForm("/gift", "GB", { ...GIFT, currency: "gbp " });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("in that currency");
    expect(spy).toHaveBeenCalledTimes(0);
  });
});
