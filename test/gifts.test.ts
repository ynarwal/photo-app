import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTACT_ADDRESS, SHARE_ORIGIN } from "../src/core/html";
import { giftEmail, parseGift } from "../src/features/plans/gift";
import { PAID_TIERS, soldTier } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_gift";
const BIG = PAID_TIERS.find((tier) => tier.plan === "guests_500")!;

async function signIn(email: string) {
  const token = `tok-gifts-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

type GiftMetadata = { plan?: string; recipient_email?: string; from_name?: string; note?: string };

function giftWebhook(sessionId: string, metadata: GiftMetadata, amount = BIG.prices.usd, currency?: string) {
  const session = { id: sessionId, amount_total: amount, currency, payment_status: "paid", metadata: { kind: "gift", ...metadata } };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

async function sendWebhook(body: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_test_stub"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body })).status;
}

function mockFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    return url.includes("stripe.com") ? Response.json({ url: CHECKOUT_URL }) : Response.json({ id: "email" });
  });
}

function resendCalls(spy: ReturnType<typeof mockFetch>) {
  return spy.mock.calls.filter(([input]) => String(input).includes("api.resend.com")).map(([, init]) => JSON.parse(String(init!.body)));
}

function postGift(fields: Record<string, string>) {
  return exports.default.fetch(`${ORIGIN}/gift`, { method: "POST", redirect: "manual", body: new URLSearchParams(fields) });
}

async function pageText(path: string, cookie = "") {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

async function creditsOf(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id, number, plan, used_at FROM pack_credits WHERE buyer_email = ? ORDER BY id").bind(email).all()).results;
}

async function giftsTo(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id, from_name, note FROM gifts WHERE recipient_email = ? ORDER BY id").bind(email).all()).results;
}

async function createEvent(email: string, cookie: string) {
  await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Wedding", date: "2099-08-01" }) });
  return (await env.DB.prepare("SELECT id FROM events WHERE host_email = ? ORDER BY id DESC").bind(email).first<{ id: number }>())!.id;
}

function giveGift(email: string, plan: string, sessionId: string, fromName = "Mum") {
  return env.DB.batch([
    env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, 1, ?, ?, 0)").bind(sessionId, email, plan),
    env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES (?, ?, ?, '', 0)").bind(sessionId, email, fromName),
  ]);
}

const VALID = { tier: "guests_500", email: " Couple@Example.com ", from_name: "Mum  and Dad", note: "Have a lovely day" };

afterEach(() => vi.restoreAllMocks());

describe("reading a gift", () => {
  it("trims and lower-cases the email, tidies the name and keeps the note", () => {
    expect(parseGift({ tier: "guests_500", email: " Couple@Example.com ", fromName: "  Mum \n and Dad ", note: " Love,\r\nus " })).toEqual({
      kind: "order",
      order: { tier: BIG, recipientEmail: "couple@example.com", fromName: "Mum and Dad", note: "Love,\nus" },
    });
    expect(parseGift({ tier: "guests_500", email: "a@b.co", fromName: "Mum", note: "" })).toMatchObject({ kind: "order", order: { note: "" } });
  });

  it("refuses each bad field with a message, and keeps what was typed", () => {
    const base = { tier: "guests_500", email: "a@b.co", fromName: "Mum", note: "" };
    const refusals: [Partial<typeof base>, string, string][] = [
      [{ tier: "free" }, "tier", "Please pick how many guests the event is for."],
      [{ tier: "" }, "tier", "Please pick how many guests the event is for."],
      [{ email: "someone@localhost" }, "email", "Please enter their full email address, like name@example.com."],
      [{ email: `${"a".repeat(250)}@b.co` }, "email", "Please enter their full email address, like name@example.com."],
      [{ fromName: "   " }, "fromName", "Please enter your name, so they know who it’s from."],
      [{ fromName: "x".repeat(61) }, "fromName", "Your name must be 60 characters or fewer."],
      [{ note: "x".repeat(281) }, "note", "The note must be 280 characters or fewer."],
    ];
    for (const [change, field, error] of refusals) {
      const values = { ...base, ...change };
      expect(parseGift(values), JSON.stringify(change)).toEqual({ kind: "refused", field, error, values });
    }
    expect(parseGift({ ...base, fromName: "x".repeat(60), note: "x".repeat(280) }).kind).toBe("order");
  });
});

describe("the gift page", () => {
  it("lists every paid tier with its guests and price, with no sign-in", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/gift`);
    expect(res.status).toBe(200);
    const page = await res.text();
    for (const tier of PAID_TIERS) {
      const label = `$${(tier.prices.usd / 100).toFixed(2)}`;
      const isUsual = tier.plan === "guests_500";
      expect(page).toContain(`<input type="radio" name="tier" value="${tier.plan}"${isUsual ? " checked" : ""} required aria-label="${tier.guests > 50 ? "Over 50" : `Up to ${tier.guests}`} guests, ${label}"`);
      expect(page).toContain(`<p class="quote of-${tier.plan}"><b>${label}</b> once</p>`);
      expect(page).toContain(`.picker:has(input[name="tier"][value="${tier.plan}"]:checked) .quote.of-${tier.plan}`);
    }
    expect(page).toContain('name="email"');
    expect(page).toContain('name="from_name" value="" maxlength="60"');
    expect(page).toContain('<textarea name="note" maxlength="280"');
    expect(page).not.toContain('id="gift-sent"');
  });

  it("has one heading, calls itself Give an event in the title, and keeps the paragraph on how a gift works", async () => {
    const page = await pageText("/gift");
    expect(page).toContain("<title>Give an event");
    expect(page.match(/<h1[^>]*>[^<]*<\/h1>/g)).toEqual(['<h1 id="gift-title">Give them every photo from their day</h1>']);
    expect(page).not.toContain("<h2");
    expect(page).not.toContain("Give someone a photo event");
    expect(page).toContain("They get an email with your name and note, then set up the event themselves and use your gift on it.");
  });

  it("thanks the gifter on return from Stripe, without repeating anything from the link", async () => {
    const page = await pageText("/gift?sent=%3Cb%3Ecouple%40example.com");
    expect(page).toContain("Your gift is on its way</h1>");
    expect(page).toContain("As soon as Stripe confirms your payment,");
    expect(page).toContain('id="gift-sent"');
    expect(page).toContain("we email them about your gift, with your name and note.");
    expect(page).not.toContain("couple");
    expect(page).not.toContain('name="from_name"');
  });

  it("tells the gifter, on the form and after payment, to email the contact address for a refund of an unused gift", async () => {
    const refundLine = `An unused gift is refunded on request: email <a href="mailto:${CONTACT_ADDRESS}">${CONTACT_ADDRESS}</a>.`;
    expect(await pageText("/gift")).toContain(refundLine);
    expect(await pageText("/gift?sent=1")).toContain(refundLine);
  });

  it("refuses bad input without calling Stripe, and keeps the form filled in", async () => {
    const spy = mockFetch();
    const res = await postGift({ ...VALID, email: "someone@localhost", note: "With <love>" });
    expect(res.status).toBe(400);
    const page = await res.text();
    expect(page).toContain('<p id="email-error" class="field-error" role="alert">Please enter their full email address, like name@example.com.</p>');
    expect(page).toContain('value="someone@localhost"');
    expect(page).toContain('value="Mum  and Dad"');
    expect(page).toContain("With &#60;love&#62;</textarea>");
    expect(page).toContain('value="guests_500" checked');
    expect(spy).not.toHaveBeenCalled();

    const noName = await (await postGift({ ...VALID, from_name: "  " })).text();
    expect(noName).toContain('id="fromName-error"');
    expect(noName).toContain('value=" Couple@Example.com "');
    const noTier = await postGift({ email: "a@b.co", from_name: "Mum" });
    expect(noTier.status).toBe(400);
    expect(await noTier.text()).toContain('id="tier-error"');
    expect(spy).not.toHaveBeenCalled();
  });

  it("opens Checkout at the tier's price, with the gift in the metadata and no email filled in", async () => {
    const spy = mockFetch();
    const res = await postGift(VALID);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
    expect(sent.has("customer_email")).toBe(false);
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe(String(BIG.prices.usd));
    expect(sent.get("line_items[0][price_data][product_data][name]")).toBe("Gift: a photo event for over 50 guests");
    expect(sent.get("metadata[kind]")).toBe("gift");
    expect(sent.get("metadata[plan]")).toBe("guests_500");
    expect(sent.get("metadata[recipient_email]")).toBe("couple@example.com");
    expect(sent.get("metadata[from_name]")).toBe("Mum and Dad");
    expect(sent.get("metadata[note]")).toBe("Have a lovely day");
    expect(sent.get("success_url")).toBe(`${ORIGIN}/gift?sent=1`);
    expect(sent.get("cancel_url")).toBe(`${ORIGIN}/gift`);
    expect(await creditsOf("couple@example.com")).toEqual([]);
  });

  it("sends no note to Stripe when there is none", async () => {
    const spy = mockFetch();
    await postGift({ ...VALID, note: "  " });
    const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
    expect(sent.has("metadata[note]")).toBe(false);
  });

  it("tells the gifter when Stripe can't open the payment page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    const res = await postGift(VALID);
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('href="/gift"');
  });
});

describe("the webhook for a gift", () => {
  const metadata = { plan: "guests_500", recipient_email: "Bride@Example.com", from_name: "Aunt Jo", note: "For <the> big day" };

  it("adds one credit and one gift, emails the recipient once, and a repeat adds and sends nothing", async () => {
    const spy = mockFetch();
    expect(await sendWebhook(giftWebhook("cs_gift_once", metadata))).toBe(204);
    expect(await sendWebhook(giftWebhook("cs_gift_once", metadata))).toBe(204);
    expect(await creditsOf("bride@example.com")).toEqual([{ stripe_session_id: "cs_gift_once", number: 1, plan: "guests_500", used_at: null }]);
    expect(await giftsTo("bride@example.com")).toEqual([{ stripe_session_id: "cs_gift_once", from_name: "Aunt Jo", note: "For <the> big day" }]);
    const emails = resendCalls(spy);
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toBe("bride@example.com");
    expect(emails[0].subject).toBe("Aunt Jo gave you a photo event");
    expect(emails[0].html).toContain("For &#60;the&#62; big day");
    expect(emails[0].html).not.toContain("<the>");
  });

  it("answers 500 and keeps the credit when the email fails, then the retry sends it once", async () => {
    let isResendDown = true;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => (isResendDown ? new Response("down", { status: 500 }) : Response.json({ id: "email" })));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const webhook = giftWebhook("cs_gift_retry", { ...metadata, recipient_email: "retry@example.com" });
    expect(await sendWebhook(webhook)).toBe(500);
    expect(await creditsOf("retry@example.com")).toEqual([{ stripe_session_id: "cs_gift_retry", number: 1, plan: "guests_500", used_at: null }]);
    expect(await env.DB.prepare("SELECT emailed_at FROM gifts WHERE stripe_session_id = 'cs_gift_retry'").first()).toEqual({ emailed_at: null });
    expect(error).toHaveBeenCalledWith("gift cs_gift_retry email not sent, so Stripe will retry the webhook");
    expect(error.mock.calls.flat().join(" ")).not.toContain("retry@example.com");
    isResendDown = false;
    expect(await sendWebhook(webhook)).toBe(204);
    expect(await sendWebhook(webhook)).toBe(204);
    expect(resendCalls(spy).map((email) => email.to)).toEqual(["retry@example.com", "retry@example.com"]);
    expect(await creditsOf("retry@example.com")).toHaveLength(1);
  });

  it("sends once when two deliveries of the same webhook race", async () => {
    const spy = mockFetch();
    const webhook = giftWebhook("cs_gift_race", { ...metadata, recipient_email: "race@example.com" });
    expect(await Promise.all([sendWebhook(webhook), sendWebhook(webhook)])).toEqual([204, 204]);
    expect(resendCalls(spy)).toHaveLength(1);
  });

  it("doesn't email again for a gift made before emails were tracked", async () => {
    const spy = mockFetch();
    await giveGift("older@example.com", "guests_100", "cs_gift_older");
    expect(await sendWebhook(giftWebhook("cs_gift_older", { ...metadata, recipient_email: "older@example.com" }))).toBe(204);
    expect(resendCalls(spy)).toEqual([]);
  });

  it("leaves pack and event payments answering 204 when email is down", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("down", { status: 500 }));
    const cookie = await signIn("payer@example.com");
    const eventId = await createEvent("payer@example.com", cookie);
    const pack = { type: "checkout.session.completed", data: { object: { id: "cs_pack_down", amount_total: 17900, payment_status: "paid", metadata: { kind: "pack", host_email: "payer@example.com" } } } };
    const event = { type: "checkout.session.completed", data: { object: { id: "cs_event_down", amount_total: BIG.prices.usd, payment_status: "paid", metadata: { event_id: String(eventId), plan: "guests_500" } } } };
    expect(await sendWebhook(JSON.stringify(pack))).toBe(204);
    expect(await sendWebhook(JSON.stringify(event))).toBe(204);
    expect((await creditsOf("payer@example.com")).length).toBeGreaterThan(0);
    expect(await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(eventId).first()).toEqual({ plan: "guests_500" });
  });

  it("reads a gift with no note, which Stripe sends without the key", async () => {
    mockFetch();
    const { note: _note, ...noNote } = metadata;
    await sendWebhook(giftWebhook("cs_gift_no_note", { ...noNote, recipient_email: "no-note@example.com" }));
    expect(await giftsTo("no-note@example.com")).toEqual([{ stripe_session_id: "cs_gift_no_note", from_name: "Aunt Jo", note: "" }]);
  });

  it("adds nothing for an underpaid gift, and logs it without the people in it", async () => {
    const spy = mockFetch();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendWebhook(giftWebhook("cs_gift_short", { ...metadata, recipient_email: "short@example.com" }, BIG.prices.usd - 1))).toBe(204);
    expect(await creditsOf("short@example.com")).toEqual([]);
    expect(await giftsTo("short@example.com")).toEqual([]);
    expect(resendCalls(spy)).toEqual([]);
    expect(warn).toHaveBeenCalledWith("gift cs_gift_short paid $22.98 for guests_500, less than its $22.99, so no credit was added");
  });

  it("adds the credit for a gift paid in pounds at the price in pounds", async () => {
    mockFetch();
    expect(await sendWebhook(giftWebhook("cs_gift_gbp", { ...metadata, recipient_email: "pounds@example.com" }, BIG.prices.gbp, "gbp"))).toBe(204);
    expect(await creditsOf("pounds@example.com")).toEqual([{ stripe_session_id: "cs_gift_gbp", number: 1, plan: "guests_500", used_at: null }]);
  });

  it("adds nothing for a gift underpaid in euros, and logs it in euros", async () => {
    mockFetch();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendWebhook(giftWebhook("cs_gift_eur_short", { ...metadata, recipient_email: "euros@example.com" }, BIG.prices.eur - 1, "eur"))).toBe(204);
    expect(await creditsOf("euros@example.com")).toEqual([]);
    expect(warn).toHaveBeenCalledWith("gift cs_gift_eur_short paid €19.98 for guests_500, less than its €19.99, so no credit was added");
  });

  it("adds nothing for a gift whose metadata doesn't read", async () => {
    mockFetch();
    await sendWebhook(giftWebhook("cs_gift_bad_tier", { ...metadata, plan: "guests_1000", recipient_email: "bad@example.com" }));
    await sendWebhook(giftWebhook("cs_gift_bad_email", { ...metadata, recipient_email: "bad" }));
    await sendWebhook(giftWebhook("cs_gift_no_name", { ...metadata, from_name: " ", recipient_email: "bad@example.com" }));
    const added = await env.DB.prepare("SELECT COUNT(*) AS n FROM pack_credits WHERE stripe_session_id LIKE 'cs_gift_bad%' OR stripe_session_id = 'cs_gift_no_name'").first();
    expect(added).toEqual({ n: 0 });
  });
});

describe("the email to the recipient", () => {
  it.each([
    [BIG, "over 50 guests"],
    [soldTier("guests_25")!, "up to 25 guests"],
  ])("says who it's from, their note, the tier and how to use it, with a sign-in link", (tier, size) => {
    const { to, subject, content } = giftEmail({ tier, recipientEmail: "couple@example.com", fromName: "Mum", note: "Enjoy!" });
    expect(to).toBe("couple@example.com");
    expect(subject).toBe("Mum gave you a photo event");
    expect(content.paragraphs).toEqual([
      `Mum gave you a photo event on everyone.camera, for ${size}. Your guests open one link or QR code and add their photos to the same place, with no app to install.`,
      "Mum wrote: “Enjoy!”",
      "To use it, sign in with this email address and create your event. Then choose Upgrade on the event’s page and use your gifted event. It never expires.",
    ]);
    expect(content.button).toEqual({ label: "Use your gift", url: `${SHARE_ORIGIN}/login` });
  });

  it("leaves the note out when there is none", () => {
    const { content } = giftEmail({ tier: BIG, recipientEmail: "couple@example.com", fromName: "Mum", note: "" });
    expect(content.paragraphs).toHaveLength(2);
    expect(content.paragraphs.join(" ")).not.toContain("wrote");
  });
});

describe("a gift on the recipient's account", () => {
  it("doesn't count as a prepaid event", async () => {
    const email = "gift-only@example.com";
    const host = await signIn(email);
    await giveGift(email, "guests_250", "cs_gift_only");
    const packs = await pageText("/host/packs", host);
    expect(packs).not.toContain('id="pack-left"');
    expect(await pageText("/host", host)).not.toMatch(/prepaid events? left/);
  });

  it("counts only a pack's credits when the host has both", async () => {
    const email = "gift-and-pack@example.com";
    const host = await signIn(email);
    await giveGift(email, "guests_250", "cs_gift_with_pack");
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_pack_with_gift', 1, ?, 'guests_250', 0)").bind(email).run();
    expect(await pageText("/host/packs", host)).toContain("<b>1</b> of 1 prepaid events left");
    expect(await pageText("/host", host)).toContain("1 prepaid event left");
  });

  it("shows one line per unused gift on the host home, and none once it's used", async () => {
    const email = "gift-home@example.com";
    const host = await signIn(email);
    await giveGift(email, "guests_100", "cs_gift_home_a", "Aunt <Jo>");
    await giveGift(email, "guests_500", "cs_gift_home_b", "The team");
    const home = await pageText("/host", host);
    expect(home).toContain('<p class="gift-line">Aunt &#60;Jo&#62; gave you an event for over 50 guests. Create an event, then use it from the event’s upgrade card.</p>');
    expect(home).toContain("The team gave you an event for over 50 guests.");
    await env.DB.prepare("UPDATE pack_credits SET used_at = 1 WHERE stripe_session_id = 'cs_gift_home_a'").run();
    const after = await pageText("/host", host);
    expect(after).not.toContain("Aunt");
    expect(after).toContain("The team gave you an event for over 50 guests.");
  });
});

function usePrepaid(id: number, cookie: string, tier: string) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/use-prepaid`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ tier }) });
}

async function usedSessions(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id FROM pack_credits WHERE buyer_email = ? AND used_at IS NOT NULL ORDER BY id").bind(email).all()).results.map((row) => row.stripe_session_id);
}

describe("using a gift on an event", () => {
  it("reads as a gift on the upgrade sheet and moves a free event to the gift's tier", async () => {
    const email = "gift-use@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveGift(email, "guests_100", "cs_gift_use");
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toContain("It’s a gift, already paid for. It gives this event room for over 50 guests");
    expect(sheet).toContain("<button type=\"submit\">Use your gifted event for over 50 guests</button>");
    expect(sheet).not.toContain("prepaid event");

    const res = await usePrepaid(id, host, "guests_500");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?checkout=gift`);
    expect(await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first()).toEqual({ plan: "guests_500" });
    expect(await usedSessions(email)).toEqual(["cs_gift_use"]);
    const page = await pageText(`/host/events/${id}?checkout=gift`, host);
    expect(page).toContain("You used your gifted event. Enjoy it! Your event now has room for over 50 guests.");
    expect(page).not.toContain("You used a prepaid event");
  });

  it("spends the gift before a pack's credit at the same tier, saying so on each button", async () => {
    const email = "gift-first@example.com";
    const host = await signIn(email);
    const first = await createEvent(email, host);
    const second = await createEvent(email, host);
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_pack_first', 1, ?, 'guests_250', 0)").bind(email).run();
    await giveGift(email, "guests_250", "cs_gift_second");

    expect(await pageText(`/host/events/${first}/upgrade`, host)).toContain(">Use your gifted event for over 50 guests</button>");
    const gifted = await usePrepaid(first, host, "guests_500");
    expect(gifted.headers.get("location")).toBe(`/host/events/${first}?checkout=gift`);
    expect(await usedSessions(email)).toEqual(["cs_gift_second"]);

    const sheet = await pageText(`/host/events/${second}/upgrade`, host);
    expect(sheet).toContain(">Use your last prepaid event</button>");
    expect(sheet).not.toContain("gifted");
    const packed = await usePrepaid(second, host, "guests_500");
    expect(packed.headers.get("location")).toBe(`/host/events/${second}?checkout=prepaid`);
    expect(await usedSessions(email)).toEqual(["cs_pack_first", "cs_gift_second"]);
    expect(await pageText(`/host/events/${second}?checkout=gift`, host)).toContain("You used your gifted event.");
  });

  it("names the number of gifts when there are several at one tier", async () => {
    const email = "gift-several@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveGift(email, "guests_50", "cs_gift_several_a");
    await giveGift(email, "guests_50", "cs_gift_several_b");
    expect(await pageText(`/host/events/${id}/upgrade`, host)).toContain(">Use 1 of your 2 gifted events for up to 50 guests</button>");
  });
});
