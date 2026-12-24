import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const DAY_MS = 24 * 60 * 60 * 1000;

async function signIn(email: string) {
  const token = `tok-pack-refund-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function addPack(email: string, sessionId: string, { boughtAt = Date.now(), paymentIntent = `pi_${sessionId}` as string | null } = {}) {
  await env.DB.batch([
    ...[1, 2, 3, 4, 5].map((n) =>
      env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, ?, ?, 'guests_250', ?)").bind(sessionId, n, email, boughtAt),
    ),
    env.DB.prepare("INSERT INTO credit_payments (stripe_session_id, payment_intent) VALUES (?, ?)").bind(sessionId, paymentIntent),
  ]);
}

function stripeFake(refundStatus = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.stripe.com/v1/checkout/sessions/")) return Response.json({ id: "cs", payment_intent: "pi_looked_up" });
    if (url === "https://api.stripe.com/v1/refunds") return Response.json(refundStatus === 200 ? { id: "re_1", status: "succeeded" } : { error: { type: "api_error" } }, { status: refundStatus });
    return Response.json({}, { status: 404 });
  });
}

function refundCalls(fetchSpy: ReturnType<typeof stripeFake>) {
  return fetchSpy.mock.calls.filter(([input]) => String(input) === "https://api.stripe.com/v1/refunds").map(([, init]) => new URLSearchParams(String(init?.body)));
}

async function packsPage(cookie: string, query = "") {
  return (await exports.default.fetch(`${ORIGIN}/host/packs${query}`, { headers: { cookie } })).text();
}

async function postRefund(cookie: string, pack: string) {
  return exports.default.fetch(`${ORIGIN}/host/packs/refund`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ pack }) });
}

async function creditsOf(sessionId: string) {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM pack_credits WHERE stripe_session_id = ?").bind(sessionId).first<{ n: number }>())!.n;
}

afterEach(() => vi.restoreAllMocks());

describe("refunding a pack from the packs page", () => {
  it("shows the button on an unused pack bought today, refunds its whole payment and removes its credits", async () => {
    const email = "refund-today@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_today");
    const page = await packsPage(cookie);
    expect(page).toContain('action="/host/packs/refund"');
    expect(page).toContain('value="cs_today"');
    expect(page).toContain("14 more days");

    const fetchSpy = stripeFake();
    const res = await postRefund(cookie, "cs_today");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/host/packs?refunded");
    const calls = refundCalls(fetchSpy);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.get("payment_intent")).toBe("pi_cs_today");
    expect(calls[0]!.has("amount"), "no amount refunds the whole payment in its own currency").toBe(false);
    expect(await creditsOf("cs_today")).toBe(0);
    expect(await env.DB.prepare("SELECT refunded_at FROM credit_payments WHERE stripe_session_id = 'cs_today'").first("refunded_at")).toEqual(expect.any(Number));

    const after = await packsPage(cookie, "?refunded");
    expect(after).toContain("Your refund is on its way.");
    expect(after).not.toContain('action="/host/packs/refund"');
  });

  it("asks Stripe for the payment of a pack bought before payments were kept", async () => {
    const email = "refund-older@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_older", { paymentIntent: null });
    const fetchSpy = stripeFake();
    expect((await postRefund(cookie, "cs_older")).status).toBe(303);
    expect(refundCalls(fetchSpy)[0]!.get("payment_intent")).toBe("pi_looked_up");
    expect(await creditsOf("cs_older")).toBe(0);
  });

  it("hides the button and refuses a refund once a credit is used, without calling Stripe", async () => {
    const email = "refund-used@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_used");
    await env.DB.prepare("UPDATE pack_credits SET used_at = ?, event_id = 1 WHERE stripe_session_id = 'cs_used' AND number = 1").bind(Date.now()).run();
    expect(await packsPage(cookie)).not.toContain('action="/host/packs/refund"');
    const fetchSpy = stripeFake();
    expect((await postRefund(cookie, "cs_used")).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await creditsOf("cs_used")).toBe(5);
  });

  it("hides the button and refuses a refund 15 days after buying, without calling Stripe", async () => {
    const email = "refund-late@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_late", { boughtAt: Date.now() - 15 * DAY_MS });
    expect(await packsPage(cookie)).not.toContain('action="/host/packs/refund"');
    const fetchSpy = stripeFake();
    expect((await postRefund(cookie, "cs_late")).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await creditsOf("cs_late")).toBe(5);
  });

  it("doesn't offer a refund for a gift through the pack button", async () => {
    const email = "refund-gift-button@example.com";
    const cookie = await signIn(email);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_gift_button', 1, ?, 'guests_100', ?)").bind(email, Date.now()),
      env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES ('cs_gift_button', ?, 'Mum', '', ?)").bind(email, Date.now()),
    ]);
    const fetchSpy = stripeFake();
    expect((await postRefund(cookie, "cs_gift_button")).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await creditsOf("cs_gift_button")).toBe(1);
  });

  it("refuses another signed-in host, without calling Stripe", async () => {
    await addPack("refund-owner@example.com", "cs_owned");
    const other = await signIn("refund-other@example.com");
    expect(await packsPage(other)).not.toContain("cs_owned");
    const fetchSpy = stripeFake();
    expect((await postRefund(other, "cs_owned")).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await creditsOf("cs_owned")).toBe(5);
  });

  it("puts the credits back when Stripe refuses the refund", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = "refund-failed@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_failed");
    stripeFake(500);
    const failed = await postRefund(cookie, "cs_failed");
    expect(failed.status).toBe(502);
    expect(await failed.text()).toContain('href="/host/packs"');
    expect(await creditsOf("cs_failed")).toBe(5);
    expect(await packsPage(cookie)).toContain('value="cs_failed"');
  });

  it("puts back all 50 events of a big pack, at their size and age, when Stripe refuses the refund", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = "refund-fifty@example.com";
    const cookie = await signIn(email);
    const boughtAt = Date.now() - 3 * DAY_MS;
    const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_fifty', ?, ?, 'guests_25', ?)");
    await env.DB.batch(Array.from({ length: 50 }, (_, i) => add.bind(i + 1, email, boughtAt)));
    const credits = () => env.DB.prepare("SELECT number, buyer_email, plan, event_id, used_at, created_at FROM pack_credits WHERE stripe_session_id = 'cs_fifty' ORDER BY number").all();
    const before = (await credits()).results;
    stripeFake(500);
    expect((await postRefund(cookie, "cs_fifty")).status).toBe(502);
    expect((await credits()).results).toEqual(before);
    expect(before).toHaveLength(50);
  });

  it("keeps the credits out when Stripe refunded the pack but its answer was lost", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = "refund-lost-answer@example.com";
    const cookie = await signIn(email);
    await addPack(email, "cs_lost");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      await env.DB.prepare("UPDATE credit_payments SET refunded_at = ? WHERE stripe_session_id = 'cs_lost'").bind(Date.now()).run();
      return Response.json({ error: { type: "api_error" } }, { status: 500 });
    });
    await postRefund(cookie, "cs_lost");
    expect(await creditsOf("cs_lost")).toBe(0);
  });
});

describe("refunding an older pack when Stripe can't say which payment it was", () => {
  it.each([
    ["refuses the lookup", async () => Response.json({}, { status: 500 })],
    ["knows no payment for it", async () => Response.json({ id: "cs", payment_intent: null })],
    ["can't be reached", async () => Promise.reject(new Error("network down"))],
  ])("keeps the credits and asks for no refund when Stripe %s", async (_, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = `refund-lookup-${crypto.randomUUID()}@example.com`;
    const sessionId = `cs_${crypto.randomUUID()}`;
    const cookie = await signIn(email);
    await addPack(email, sessionId, { paymentIntent: null });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(answer);
    expect((await postRefund(cookie, sessionId)).status).toBe(502);
    expect(refundCalls(fetchSpy)).toEqual([]);
    expect(await creditsOf(sessionId)).toBe(5);
  });
});
