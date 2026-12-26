import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { homeLink } from "../src/core/html";
import worker from "../src/index";

describe("home page", () => {
  it("lays the photos on a table with a count, loose photos and a gap, right after the hero text", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect([...page.matchAll(/<div class="snap"[^>]*><span><img src="\/e\/demo\/photos\/[0-9a-f-]+\/thumb" alt="">/g)]).toHaveLength(24);
    expect(page).toContain('<a class="table-link" href="/demo" aria-label="Open the sample event">');
    expect(page).toContain('<div class="table" data-shape="wedding">');
    expect(page).toContain('<span id="counter"');
    expect(page).toContain('<div class="hand"');
    expect(page).toContain('<button type="button" id="add"');
    expect(page).not.toContain('class="add"');
    expect(page.indexOf('class="table"')).toBeLessThan(page.indexOf("how-title"));
    expect(page).toContain('<header class="band">\n<div class="brand"><a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a><nav aria-label="Site"><a href="/pricing">Pricing</a><a href="/gift">Gift an event</a><a href="/organisers">For organisers</a><a href="/login">Sign in</a></nav>');
  });

  it("answers questions instead of showing tiles or the guest and host bullet lists", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page.match(/<details><summary>/g)?.length).toBeGreaterThanOrEqual(15);
    expect(page).not.toMatch(/class="tile[" ]/);
    expect(page).not.toContain("What guests get");
    expect(page).not.toContain("What hosts get");
  });

  it("serves the landing page as HTML", async () => {
    const response = await exports.default.fetch("https://example.com/");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const page = await response.text();
    expect(page).toContain("<h1>Everyone’s photos,\nall in one place.</h1>");
    expect(page).toContain('<a class="cta" href="/login?next=/host/new">Create an event</a>');
    expect(page).toContain("<title>everyone.camera: one link for everyone’s photos</title>");
    expect(page).toContain('<meta name="description"');
    expect(page).not.toContain("Coming soon");
    expect(page).toContain("Looking for an event? Open your host’s link or QR code.");
    expect(page).toContain(`<footer>${homeLink()}<a href="/weddings">Weddings</a><a href="/birthdays">Birthdays</a><a href="/races">Races</a><a href="/conferences">Conferences</a><a href="/trips">Trips</a><a href="/work-events">Work events</a><a href="/street-parties">Street parties</a><a href="/pricing">Pricing</a><a href="/gift">Give an event</a><a href="/organisers">For organisers</a><a href="/demo">Sample event</a><a href="/feedback">Feedback</a><a href="mailto:hello@example.test">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><small>`);
    expect(page).toContain("Everyone can see and download every photo, unless you hold some back.");
    expect(page.match(/<p class="step-text">/g)).toHaveLength(3);
    expect(page).toContain("The host gets warning emails first, with a link to download every photo as a zip, and can extend a paid event once by 30 days.");
  });

  it("sends a signed-in host to their events", async () => {
    const token = "landing-host-token";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(hash, "landing@example.com", Date.now() + 3600_000)
      .run();
    const response = await exports.default.fetch("https://example.com/", { headers: { cookie: `session=${token}` } });
    const page = await response.text();
    expect(page).toContain('<a class="cta" href="/host">Your events</a>');
    expect(page).not.toContain('href="/login"');
    expect(page).not.toContain("Sign in");
  });
});

describe("health check", () => {
  it("returns ok JSON at /health", async () => {
    const response = await exports.default.fetch("https://example.com/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", version: "dev", nightly_finished_at: expect.any(Number), payments_configured: true, email_configured: true });
  });

  it("says which of payments and email are not set up, without showing a secret", async () => {
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const health = async (changed: Record<string, string | undefined>) => {
      const response = await worker.fetch(new Request("https://example.com/health"), { ...env, ...changed } as unknown as Env, ctx);
      return { text: await response.clone().text(), ...(await response.json<{ payments_configured: boolean; email_configured: boolean }>()) };
    };

    expect(await health({ STRIPE_WEBHOOK_SECRET: undefined })).toMatchObject({ payments_configured: false, email_configured: true });
    expect(await health({ STRIPE_SECRET_KEY: "" })).toMatchObject({ payments_configured: false, email_configured: true });
    expect(await health({ RESEND_API_KEY: "" })).toMatchObject({ payments_configured: true, email_configured: false });
    const { text } = await health({});
    expect(text).not.toContain(env.STRIPE_SECRET_KEY);
    expect(text).not.toContain(env.STRIPE_WEBHOOK_SECRET);
    expect(text).not.toContain(env.RESEND_API_KEY);
  });

  it("keeps serving the landing page on other paths", async () => {
    const response = await exports.default.fetch("https://example.com/healthz");

    expect(response.headers.get("content-type")).toContain("text/html");
  });
});
