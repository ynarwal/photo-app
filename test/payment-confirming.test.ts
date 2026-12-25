import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { afterCheck, MOST_CHECKS } from "../src/features/plans/client/_payment-confirming";

const WAITING = '<p class="plan-note" role="status" id="payment-confirming">Thanks.</p>';
const DONE = '<p class="plan-note" role="status" id="payment-done">Thanks, your payment went through.</p>';

describe("waiting for Stripe to confirm a payment", () => {
  it("reloads once the page no longer says it is confirming", () => {
    expect(afterCheck(DONE, "payment-confirming", 1)).toBe("reload");
    expect(afterCheck(DONE, "payment-confirming", MOST_CHECKS)).toBe("reload");
  });

  it("checks again while the page still says it is confirming", () => {
    expect(afterCheck(WAITING, "payment-confirming", 1)).toBe("check-again");
    expect(afterCheck(WAITING, "payment-confirming", MOST_CHECKS - 1)).toBe("check-again");
  });

  it("checks again when the page couldn't be fetched, rather than reloading into an error", () => {
    expect(afterCheck(null, "payment-confirming", 1)).toBe("check-again");
  });

  it("stops after the last check and asks the host to reload", () => {
    expect(afterCheck(WAITING, "payment-confirming", MOST_CHECKS)).toBe("ask-to-reload");
    expect(afterCheck(null, "payment-confirming", MOST_CHECKS)).toBe("ask-to-reload");
  });

  it("looks for the note it was given, so the packs page waits on its own", () => {
    expect(afterCheck(WAITING, "pack-confirming", 1)).toBe("reload");
    expect(afterCheck('<p role="status" id="pack-confirming">Thanks.</p>', "pack-confirming", 1)).toBe("check-again");
  });
});

describe("the page a host comes back to from Checkout", () => {
  const ORIGIN = "https://example.com";
  const SCRIPT = /<script type="module" src="\/assets\/payment-confirming\.[^"]+\.js">/;

  async function signIn(email: string) {
    const token = `tok-confirming-${crypto.randomUUID()}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
    return `session=${token}`;
  }

  async function page(path: string, cookie: string) {
    return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
  }

  it("checks for the payment while the host event page says it is confirming, and not otherwise", async () => {
    const email = "confirming-host@example.com";
    const cookie = await signIn(email);
    await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Waiting party", date: "2099-08-01" }) });
    const id = (await env.DB.prepare("SELECT id FROM events WHERE host_email = ?").bind(email).first<{ id: number }>())!.id;

    expect(await page(`/host/events/${id}?checkout=done&tier=guests_25`, cookie)).toMatch(SCRIPT);
    expect(await page(`/host/events/${id}`, cookie)).not.toMatch(SCRIPT);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect(await page(`/host/events/${id}?checkout=done&tier=guests_25`, cookie)).not.toMatch(SCRIPT);
  });

  it("checks for the pack while the packs page says it is confirming, and not otherwise", async () => {
    const cookie = await signIn("confirming-packs@example.com");
    expect(await page("/host/packs?bought=cs_not_here_yet", cookie)).toMatch(SCRIPT);
    expect(await page("/host/packs", cookie)).not.toMatch(SCRIPT);
  });
});
