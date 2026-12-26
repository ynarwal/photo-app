import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../src/core/theme";
import { sessionHash } from "../src/core/host-session";
import { countUploader, emailHostNearPhotoLimit } from "../src/features/plans/limits";
import { findUnusedGifts, spendPackCredit } from "../src/features/plans/queries";
import { nearPhotoLimit, PAID_TIERS, PHOTO_LIMITS } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const UNSOLD_PLAN = "guests_75";

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#fffaf0", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "acme-logo.png",
  privacyUrl: null,
  icon: null,
  preview: null,
  headingFont: null,
  bodyFont: null,
  headerImage: null,
} satisfies Theme;

async function signIn(email: string) {
  const token = `tok-gaps-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function addEvent(hostEmail: string, plan = "free", siteId: number | null = null) {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES (?, 'Gala', '2099-08-01', ?, ?, ?, ?) RETURNING id")
    .bind(hostEmail, crypto.randomUUID().replaceAll("-", ""), Date.now(), plan, siteId)
    .first<{ id: number }>();
  return row!.id;
}

async function addCredit(sessionId: string, email: string, plan: string) {
  await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, 1, ?, ?, ?)").bind(sessionId, email, plan, Date.now()).run();
}

function post(path: string, cookie: string, body: URLSearchParams | string) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { cookie }, body });
}

async function pageText(path: string, cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

async function sendWebhook(type: string, object: object, secret = "whsec_test_stub") {
  const body = JSON.stringify({ type, data: { object } });
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  return exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body });
}

function paidCheckout(sessionId: string, amount: number, metadata: object, secret?: string) {
  const session = { id: sessionId, amount_total: amount, currency: "usd", payment_status: "paid", payment_intent: `pi_${sessionId}`, metadata };
  return sendWebhook("checkout.session.completed", session, secret);
}

function refund(paymentIntent: string) {
  return sendWebhook("charge.refunded", { payment_intent: paymentIntent, refunded: true });
}

function stubFetch(body: object, status = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(body, { status }));
}

function quiet(level: "log" | "warn" | "error") {
  return vi.spyOn(console, level).mockImplementation(() => {});
}

afterEach(() => vi.restoreAllMocks());

describe("a webhook the app turns down tells Stripe why in plain text", () => {
  const refused = [
    { why: "a bad signature", status: 400, text: "Bad signature", send: () => paidCheckout("cs_forged", 17900, {}, "whsec_wrong") },
    {
      why: "a refund it can't look up",
      status: 500,
      text: "Refund lookup failed",
      send: () => {
        stubFetch({}, 500);
        return refund("pi_unknown");
      },
    },
    {
      why: "a pack it doesn't sell",
      status: 500,
      text: "Unknown pack",
      send: () => paidCheckout("cs_unsold", 100, { kind: "sized_pack", host_email: "unsold@example.com", events: "1000", plan: "guests_100" }),
    },
    {
      why: "a gift email that didn't send",
      status: 500,
      text: "Gift email not sent",
      send: () => {
        stubFetch({}, 500);
        return paidCheckout("cs_gift_unsent", 1749, { kind: "gift", plan: "guests_100", recipient_email: "unsent@example.com", from_name: "Mum" });
      },
    },
  ];

  it.each(refused)("answers $status for $why", async ({ status, text, send }) => {
    quiet("error");
    const res = await send();
    expect(res.status).toBe(status);
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(await res.text()).toBe(text);
  });
});

describe("a refund in the logs", () => {
  it("says how many unused credits it removed", async () => {
    const log = quiet("log");
    const email = "partly-used@example.com";
    await paidCheckout("cs_partly_used", 17900, { kind: "pack", host_email: email });
    await env.DB.prepare("UPDATE pack_credits SET used_at = ? WHERE stripe_session_id = 'cs_partly_used' AND number = 1").bind(Date.now()).run();

    await refund("pi_cs_partly_used");

    expect(log).toHaveBeenCalledWith("refund of cs_partly_used removed 4 unused credits");
  });

  it("says nothing, and records nothing, when the payment was an event upgrade", async () => {
    const log = quiet("log");
    stubFetch({ data: [{ id: "cs_upgrade", metadata: { event_id: "1", plan: "guests_25" } }] });

    expect((await refund("pi_event_upgrade")).status).toBe(204);

    expect(log).not.toHaveBeenCalled();
    const recorded = await env.DB.prepare("SELECT COUNT(*) AS rows FROM credit_payments WHERE payment_intent = 'pi_event_upgrade'").first("rows");
    expect(recorded).toBe(0);
  });
});

describe("paying", () => {
  it("asks the host for a bigger tier when the one posted isn't above the event's plan", async () => {
    const email = "not-above@example.com";
    const cookie = await signIn(email);
    const id = await addEvent(email, "guests_50");

    const res = await post(`/host/events/${id}/upgrade`, cookie, new URLSearchParams({ tier: "guests_25" }));

    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Please pick a guest tier above this event’s plan.");
  });

  it.each([
    ["guests_50", "up to 50 guests"],
    ["guests_500", "over 50 guests"],
  ])("names the guest tier %s on Stripe's payment page", async (tier, size) => {
    const email = `named-${tier}@example.com`;
    const cookie = await signIn(email);
    const id = await addEvent(email);
    const stripe = stubFetch({ url: "https://checkout.stripe.com/c/pay/cs_named" });

    await post(`/host/events/${id}/upgrade`, cookie, new URLSearchParams({ tier }));

    const sent = stripe.mock.calls[0]![1]!.body as URLSearchParams;
    expect(sent.get("line_items[0][price_data][product_data][name]")).toBe(`Photo event for ${size}`);
  });

  it("leads back to the prices by name when Stripe is down", async () => {
    quiet("error");
    const email = "stripe-down@example.com";
    const cookie = await signIn(email);
    const id = await addEvent(email);
    stubFetch({}, 500);

    const res = await post(`/host/events/${id}/upgrade`, cookie, new URLSearchParams({ tier: "guests_50" }));

    expect(await res.text()).toContain(`<a class="home" href="/host/events/${id}/upgrade">Back to the prices</a>`);
  });

  it("asks the host to reload when a pack order isn't a form", async () => {
    const cookie = await signIn("not-a-form@example.com");

    const res = await post("/host/packs", cookie, "not a form");

    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Please reload the page, then pick how many events you want and how many guests each one is for.");
  });
});

describe("the event packs page", () => {
  const notices = [
    { visit: "a plain visit", path: "/host/packs", shown: [] },
    { visit: "coming back from a refund", path: "/host/packs?refunded", shown: ["pack-refunded"] },
    { visit: "coming back from Stripe before the webhook", path: "/host/packs?bought=cs_pending", shown: ["pack-confirming"] },
  ];

  it.each(notices)("shows only the notices that belong to $visit", async ({ path, shown }) => {
    const cookie = await signIn("notices@example.com");

    const page = await pageText(path, cookie);

    const found = ["pack-refunded", "pack-confirming", "pack-done"].filter((id) => page.includes(`id="${id}"`));
    expect(found).toEqual(shown);
  });

  it("offers a refund only for packs of a size still sold", async () => {
    const email = "old-size@example.com";
    const cookie = await signIn(email);
    await addCredit("cs_sold_size", email, "guests_100");
    await addCredit("cs_old_size", email, UNSOLD_PLAN);

    const page = await pageText("/host/packs", cookie);

    expect([...page.matchAll(/name="pack" value="([^"]*)"/g)].map((match) => match[1])).toEqual(["cs_sold_size"]);
  });
});

it("lists only gifts of a size still sold", async () => {
  const email = "old-gift@example.com";
  const tokenHash = await sessionHash(new Request("https://example.com", { headers: { cookie: await signIn(email) } }));
  for (const [sessionId, fromName, plan] of [["cs_gift_sold", "Mum", "guests_100"], ["cs_gift_old", "Dad", UNSOLD_PLAN]] as const) {
    await addCredit(sessionId, email, plan);
    await env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES (?, ?, ?, '', 1)").bind(sessionId, email, fromName).run();
  }

  const gifts = await findUnusedGifts(env, tokenHash!);

  expect(gifts).toEqual([{ fromName: "Mum", tier: PAID_TIERS.find((tier) => tier.plan === "guests_500") }]);
});

describe("an event that has been deleted", () => {
  it("doesn't take the host's prepaid event", async () => {
    const email = "deleted-event@example.com";
    await addCredit("cs_unspent", email, "guests_100");

    const outcome = await spendPackCredit(env, 987655, email, PAID_TIERS.find((tier) => tier.plan === "guests_500")!);

    expect(outcome).toBe("none-left");
    expect(await env.DB.prepare("SELECT used_at FROM pack_credits WHERE stripe_session_id = 'cs_unspent'").first("used_at")).toBeNull();
  });
});

it("can trip a limit email on a guest's first photo only", async () => {
  const id = await addEvent("first-photo@example.com");

  expect((await countUploader(env, id, "guest-twice")).canTripLimitEmail).toBe(true);
  expect((await countUploader(env, id, "guest-twice")).canTripLimitEmail).toBe(false);
});

it("sends a company's near-full email in its own look, with its logo from its own address", async () => {
  const email = "host@acme.test";
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<{ id: number }>();
  await env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.acme.test', ?, 1)").bind(site!.id).run();
  await env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, 1)").bind(site!.id, JSON.stringify(THEME)).run();
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, email).run();
  const id = await addEvent(email, "guests_25", site!.id);
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  ).bind(nearPhotoLimit(PHOTO_LIMITS.guests_25!), id).run();
  const resend = stubFetch({ id: "email" });

  await emailHostNearPhotoLimit(env, id, "guests_25");

  const mail = JSON.parse(String(resend.mock.calls[0]![1]!.body)) as { html: string };
  expect(mail.html).toContain("https://photos.acme.test/theme/acme-logo.png");
  expect(mail.html).toContain("#0b3d91");
});
