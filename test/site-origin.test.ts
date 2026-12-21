import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runDigests, runRecaps } from "../src/index";

const ORIGIN = "https://example.com";
const MAIN_ORIGIN = "http://localhost:8787";
const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const AFTER_RECAP = Date.parse(EVENT_DATE) + 4 * DAY;

afterEach(() => vi.restoreAllMocks());

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

type Site = { id: number; origin: string; otherHostnames: string[] };

// The other hostnames go in first, so a lookup that ignores is_primary would find one of them.
async function makeSite(slug: string): Promise<Site> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(slug, Date.now()).first<{ id: number }>();
  const otherHostnames = [`${slug}.fallback.example`, `old.${slug}.example`];
  const primary = `photos.${slug}.example`;
  const add = env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, ?)");
  await env.DB.batch([...otherHostnames.map((hostname) => add.bind(hostname, site!.id, 0)), add.bind(primary, site!.id, 1)]);
  return { id: site!.id, origin: `https://${primary}`, otherHostnames };
}

async function makeEvent(host: string, token: string, siteId: number | null): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, site_id) VALUES (?, 'Party', ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, EVENT_DATE, token, AFTER_RECAP - 50 * DAY, Date.now() + 30 * DAY, siteId)
    .first<{ id: number }>();
  return row!.id;
}

async function subscribe(eventId: number, email: string): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)").bind(eventId, email, token).run();
  return token;
}

async function addStarredPhoto(eventId: number): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, starred_at, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, 'someone-else')")
    .bind(crypto.randomUUID(), eventId, AFTER_RECAP, AFTER_RECAP)
    .run();
}

function mockEmail() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
}

function mailTo(sent: ReturnType<typeof mockEmail>, to: string): { text: string; html: string; headers: Record<string, string> } {
  const mails = sent.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)));
  return mails.find((mail) => mail.to === to);
}

function expectNoOtherHostname(site: Site, text: string) {
  for (const hostname of site.otherHostnames) expect(text).not.toContain(hostname);
}

describe("guest links of an event on a company site", () => {
  it("use the site's primary address on the host event page, and the main address for other events", async () => {
    const site = await makeSite("acme-page");
    const company = "c0".repeat(16);
    const main = "c1".repeat(16);
    const companyId = await makeEvent("site-page@example.com", company, site.id);
    const mainId = await makeEvent("site-page@example.com", main, null);
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, 'site-page@example.com', 0)").bind(site.id).run();
    const cookie = await signIn("site-page@example.com", "tok-site-page");

    const companyPage = await (await exports.default.fetch(`${ORIGIN}/host/events/${companyId}`, { headers: { cookie } })).text();
    expect(companyPage).toContain(`data-link="${site.origin}/e/${company}"`);
    expect(companyPage).not.toContain(`${MAIN_ORIGIN}/e/${company}`);
    expectNoOtherHostname(site, companyPage);

    const mainPage = await (await exports.default.fetch(`${ORIGIN}/host/events/${mainId}`, { headers: { cookie } })).text();
    expect(mainPage).toContain(`data-link="${MAIN_ORIGIN}/e/${main}"`);
    expect(mainPage).not.toContain(site.origin);
  });

  it("use the site's primary address in digest emails, and the main address for other events", async () => {
    const site = await makeSite("acme-digest");
    const company = "c2".repeat(16);
    const main = "c3".repeat(16);
    const companyId = await makeEvent("site-digest@example.com", company, site.id);
    const mainId = await makeEvent("site-digest@example.com", main, null);
    const companySub = await subscribe(companyId, "company@example.com");
    const mainSub = await subscribe(mainId, "main@example.com");
    await addStarredPhoto(companyId);
    await addStarredPhoto(mainId);
    const sent = mockEmail();

    await runDigests(env, AFTER_RECAP + DAY);

    const companyMail = mailTo(sent, "company@example.com");
    expect(companyMail.text).toContain(`${site.origin}/e/${company}`);
    expect(companyMail.headers["List-Unsubscribe"]).toBe(`<${site.origin}/unsubscribe/${companySub}>`);
    expect(companyMail.text).not.toContain(`${MAIN_ORIGIN}/e/`);
    expectNoOtherHostname(site, companyMail.html);

    const mainMail = mailTo(sent, "main@example.com");
    expect(mainMail.text).toContain(`${MAIN_ORIGIN}/e/${main}`);
    expect(mainMail.headers["List-Unsubscribe"]).toBe(`<${MAIN_ORIGIN}/unsubscribe/${mainSub}>`);
    expect(mainMail.html).not.toContain(site.origin);
  });

  it("use the site's primary address in recap emails", async () => {
    const site = await makeSite("acme-recap");
    const company = "c4".repeat(16);
    const companyId = await makeEvent("site-recap@example.com", company, site.id);
    await addStarredPhoto(companyId);
    const unsubscribe = await subscribe(companyId, "recap@example.com");
    const sent = mockEmail();

    await runRecaps(env, AFTER_RECAP);

    const mail = mailTo(sent, "recap@example.com");
    expect(mail.text).toContain(`${site.origin}/e/${company}`);
    expect(mail.headers["List-Unsubscribe"]).toBe(`<${site.origin}/unsubscribe/${unsubscribe}>`);
    expectNoOtherHostname(site, mail.html);
  });

  it("use the site's primary address in an invite link a guest asks for", async () => {
    const site = await makeSite("acme-invite");
    const company = "c5".repeat(16);
    const companyId = await makeEvent("site-invite@example.com", company, site.id);
    const inviteToken = "c6".repeat(16);
    await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(companyId).run();
    await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, ?)").bind(companyId, inviteToken, Date.now()).run();
    const sent = mockEmail();

    const res = await exports.default.fetch(`${site.origin}/e/${company}/invite-link`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "email=guest%40example.com",
    });

    expect(res.status).toBe(200);
    const mail = mailTo(sent, "guest@example.com");
    expect(mail.text).toContain(`${site.origin}/i/${inviteToken}`);
    expectNoOtherHostname(site, mail.html);
  });
});
