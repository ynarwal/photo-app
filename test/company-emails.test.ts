import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "../src/index";
import { emailBody, emailHtml } from "../src/core/email";
import { APP_NAME } from "../src/core/html";
import type { Theme } from "../src/core/theme";
import { emailHostAtLimits } from "../src/features/plans/limits";
import { emailHostAboutFlag } from "../src/features/ai-check/flag-email";

const MAIN = "https://example.com";
const MAIN_ORIGIN = "http://localhost:8787";
const ACME = "https://photos.acme.test";
const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const MORNING_AFTER = Date.parse(EVENT_DATE) + 1.5 * DAY;
const RECAP_TIME = Date.parse(EVENT_DATE) + 4 * DAY;
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const BRAND = "#0b3d91";
const ROSE = "#c2335f";
const COBALT = "#1f4fd8";
const COMPANY_HOST = "host@acme.test";
const PERSONAL_HOST = "personal-host@example.com";
const COMPANY_SESSION = "session=company-emails-acme";
const PERSONAL_SESSION = "session=company-emails-personal";

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#fffaf0", text: "#1b1b1b", mutedText: "#555555", brand: BRAND, onBrand: "#ffffff" },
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

type Mail = { from: string; to: string; subject: string; text: string; html: string };
type EventKey = "paid" | "unpaid" | "personal";

const EVENTS: Record<EventKey, { name: string; token: string; plan: string; host: string; isCompany: boolean }> = {
  paid: { name: "Acme launch", token: "e1".repeat(16), plan: "guests_25", host: COMPANY_HOST, isCompany: true },
  unpaid: { name: "Acme picnic", token: "e2".repeat(16), plan: "free", host: COMPANY_HOST, isCompany: true },
  personal: { name: "Our party", token: "e3".repeat(16), plan: "guests_25", host: PERSONAL_HOST, isCompany: false },
};
const ids: Record<string, number> = {};

afterEach(() => vi.restoreAllMocks());

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, cookie: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(cookie.replace("session=", "")), email, Date.now() + 3600_000)
    .run();
}

async function addPhoto(eventId: number, starred: boolean) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?, ?)")
    .bind(crypto.randomUUID(), eventId, RECAP_TIME - 60 * DAY, starred ? RECAP_TIME - 60 * DAY : null)
    .run();
}

async function subscribe(eventId: number, email: string): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)").bind(eventId, email, token).run();
  return token;
}

beforeAll(async () => {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', ?) RETURNING id").bind(Date.now()).first<{ id: number }>();
  const siteId = site!.id;
  ids.site = siteId;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(ACME).hostname, siteId),
    env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)").bind(siteId, COMPANY_HOST, Date.now()),
    env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, ?)").bind(siteId, JSON.stringify(THEME), Date.now()),
  ]);
  await env.PHOTOS.put(`sites/${siteId}/${THEME.logo}`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
  for (const [key, event] of Object.entries(EVENTS)) {
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, site_id, wrapper) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'rose') RETURNING id",
    )
      .bind(event.host, event.name, EVENT_DATE, event.token, RECAP_TIME - 50 * DAY, RECAP_TIME + 29 * DAY, event.plan, event.isCompany ? siteId : null)
      .first<{ id: number }>();
    ids[key] = row!.id;
    await addPhoto(row!.id, true);
  }
  await signIn(COMPANY_HOST, COMPANY_SESSION);
  await signIn(PERSONAL_HOST, PERSONAL_SESSION);
});

function mockEmail() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
}

function mailAbout(sent: ReturnType<typeof mockEmail>, key: EventKey, to?: string): Mail {
  const mails: Mail[] = sent.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)));
  const mail = mails.find((m) => m.subject.includes(EVENTS[key].name) && (to === undefined || m.to === to));
  if (!mail) throw new Error(`No email about ${key}`);
  return mail;
}

function expectCompanyLook(mail: Mail) {
  expect(mail.from).toBe(`Acme Photos <${EMAIL_FROM}>`);
  expect(mail.html).toContain(`<img src="${ACME}/theme/acme-logo.png" height="32" alt="Acme Photos"`);
  expect(mail.html).toContain(`<tr><td bgcolor="${BRAND}" style="background:${BRAND};padding:24px;`);
  expect(mail.html).toContain("border-radius:999px;background:#0b3d91;color:#ffffff;");
  expect(mail.html).toContain("background:#fffaf0;");
  expect(mail.html).toContain("Sent by Acme Photos.");
  const shown = [mail.subject, mail.text, mail.html].join("\n");
  expect(shown).not.toContain(APP_NAME);
  expect(shown).not.toContain(ROSE);
}

// Guests are never sent to our address. A host's links to manage the event go to the main site, where members sign in.
function expectOnlyCompanyAddress(mail: Mail) {
  expect(`${mail.text}\n${mail.html}`).not.toContain(MAIN_ORIGIN);
  expect(mail.text).toContain(ACME);
}

function expectOurLook(mail: Mail) {
  expect(mail.from).toBe(EMAIL_FROM);
  expect(mail.html).not.toContain(COBALT);
  expect(mail.html).not.toContain(ROSE);
  expect(mail.html).toContain('border-radius:3px;"><tr><td style="padding:24px 24px 0 24px;');
  expect(mail.html).toContain(`Sent by ${APP_NAME}.`);
  expect(mail.html).toContain("background:#f8f8f8;");
  expect(mail.html).not.toContain(BRAND);
  expect(mail.html).not.toContain("/theme/");
  expect(mail.html).not.toContain("Acme Photos");
}

function expectEveryLook(sent: ReturnType<typeof mockEmail>, options: { isGuestEmail: boolean }) {
  const paid = mailAbout(sent, "paid");
  expectCompanyLook(paid);
  if (options.isGuestEmail) expectOnlyCompanyAddress(paid);
  expectOurLook(mailAbout(sent, "unpaid"));
  expectOurLook(mailAbout(sent, "personal"));
}

describe("a paid company event's emails", () => {
  it("send the digest under the company's name, in its look", async () => {
    for (const key of Object.keys(EVENTS)) await subscribe(ids[key]!, `digest-${key}@example.com`);
    const sent = mockEmail();
    await runDigests(env, RECAP_TIME);
    expectEveryLook(sent, { isGuestEmail: true });
  });

  it("send the recap without our offer to make an event", async () => {
    for (const key of Object.keys(EVENTS)) await subscribe(ids[key]!, `recap-${key}@example.com`);
    const sent = mockEmail();
    await runRecaps(env, RECAP_TIME);
    expectEveryLook(sent, { isGuestEmail: true });
    expect(mailAbout(sent, "paid").html).not.toContain("Make your own event");
    expect(mailAbout(sent, "personal").html).toContain("Make your own event");
  });

  it("send the invite a host adds", async () => {
    const sent = mockEmail();
    for (const key of Object.keys(EVENTS) as EventKey[]) {
      const cookie = EVENTS[key].isCompany ? COMPANY_SESSION : PERSONAL_SESSION;
      const res = await exports.default.fetch(`${MAIN}/host/events/${ids[key]}/invites`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie },
        body: new URLSearchParams({ email: `invite-${key}@example.com` }),
        redirect: "manual",
      });
      expect(res.status, key).toBe(EVENTS[key].plan === "free" ? 403 : 303);
    }
    expect(sent, "a free event sends no invitation").toHaveBeenCalledTimes(2);
    const paid = mailAbout(sent, "paid");
    expectCompanyLook(paid);
    expectOnlyCompanyAddress(paid);
    expectOurLook(mailAbout(sent, "personal"));
  });

  it("send the invite link a guest asks for on an invite-only event", async () => {
    await env.DB.prepare("UPDATE events SET invite_only = 1, expires_at = ? WHERE id = ?").bind(Date.now() + DAY, ids.paid).run();
    const sent = mockEmail();
    const res = await exports.default.fetch(`${ACME}/e/${EVENTS.paid.token}/invite-link`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "email=invite-paid%40example.com",
    });
    await env.DB.prepare("UPDATE events SET invite_only = 0, expires_at = ? WHERE id = ?").bind(RECAP_TIME + 29 * DAY, ids.paid).run();
    expect(res.status).toBe(200);
    const mail = mailAbout(sent, "paid");
    expectCompanyLook(mail);
    expectOnlyCompanyAddress(mail);
  });

  it("send the expiry warning", async () => {
    const sent = mockEmail();
    await runExpiry(env, RECAP_TIME + 22 * DAY);
    expectEveryLook(sent, { isGuestEmail: false });
  });

  it("send the morning-after summary", async () => {
    const sent = mockEmail();
    await runHostSummaries(env, MORNING_AFTER);
    expectEveryLook(sent, { isGuestEmail: false });
  });

  it("send the email that a paid plan's guests are past its limit", async () => {
    const sent = mockEmail();
    for (const key of ["paid", "personal"] as const) {
      const addGuest = env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)");
      await env.DB.batch(Array.from({ length: 26 }, (_, i) => addGuest.bind(ids[key]!, `limit-${i}`, Date.now())));
      await emailHostAtLimits(env, ids[key]!);
    }
    expectCompanyLook(mailAbout(sent, "paid"));
    expectOurLook(mailAbout(sent, "personal"));
  });

  it("send the email about a flagged photo", async () => {
    const sent = mockEmail();
    for (const key of Object.keys(EVENTS)) await emailHostAboutFlag(env, ids[key]!, "violence");
    expectCompanyLook(mailAbout(sent, "paid"));
    expectOurLook(mailAbout(sent, "unpaid"));
    expectOurLook(mailAbout(sent, "personal"));
  });

  it("send the zip link a host asks for", async () => {
    const sent = mockEmail();
    for (const key of Object.keys(EVENTS) as EventKey[]) {
      const cookie = EVENTS[key].isCompany ? COMPANY_SESSION : PERSONAL_SESSION;
      const res = await exports.default.fetch(`${MAIN}/host/events/${ids[key]}/download-link`, { method: "POST", headers: { cookie }, redirect: "manual" });
      expect(res.status).toBe(303);
    }
    expectEveryLook(sent, { isGuestEmail: true });
  });
});

describe("a company email's sender and logo", () => {
  const company = (theme: Theme, logoUrl: string | null) => ({ theme, logoUrl });
  const content = { eventName: "Launch", preheader: "Hi", paragraphs: ["Hello"], button: { label: "Open", url: `${ACME}/e/x` } };

  it("quotes an app name that would otherwise break the From header", () => {
    const from = emailBody({ ...content, company: company({ ...THEME, appName: 'Acme, Inc. "Photos"' }, null) }).from;
    expect(from).toBe(`"Acme, Inc. \\"Photos\\"" <${EMAIL_FROM}>`);
  });

  it("names the app in text when the theme has no logo", () => {
    const html = emailHtml({ ...content, company: company({ ...THEME, logo: null }, null) });
    expect(html).not.toContain("<img");
    expect(html).toContain(">Acme Photos</div>Launch</td>");
  });

  it("fills an image header with the brand colour, without the image", () => {
    const html = emailHtml({ ...content, company: company({ ...THEME, header: "image", headerImage: "header-1a2b3c4d.jpg" }, null) });
    expect(html).toContain(`<tr><td bgcolor="${BRAND}" style="background:${BRAND};padding:24px;`);
    expect(html).not.toContain("header-1a2b3c4d");
  });

  it("draws a ruled header on the background, over a line in the brand colour", () => {
    const html = emailHtml({ ...content, company: company({ ...THEME, header: "rule" }, null) });
    expect(html).toContain(`<tr><td bgcolor="#fffaf0" style="background:#fffaf0;padding:24px;border-bottom:4px solid ${BRAND};`);
  });
});

describe("the company's logo on its own address", () => {
  it("is served without any cookie, for emails", async () => {
    const res = await exports.default.fetch(`${ACME}/theme/${THEME.logo}`, { headers: { accept: "image/*" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG_BYTES);
  });

  it("is only the live theme's logo, and only on the company's address", async () => {
    await env.PHOTOS.put(`sites/${ids.site}/old-logo.png`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
    expect((await exports.default.fetch(`${ACME}/theme/old-logo.png`)).status).toBe(404);
    expect((await exports.default.fetch(`${MAIN}/theme/${THEME.logo}`)).status).toBe(404);
    expect((await exports.default.fetch(`${MAIN_ORIGIN}/theme/${THEME.logo}`)).status).toBe(404);
    expect((await exports.default.fetch(`${ACME}/theme/%61cme-logo.png`)).status).toBe(404);
  });
});

describe("the unsubscribe page", () => {
  it("wears the company's theme and names its app on the company's address", async () => {
    const token = await subscribe(ids.paid!, "leaving@example.com");
    const res = await exports.default.fetch(`${ACME}/unsubscribe/${token}`);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("You’re unsubscribed");
    expect(page).toContain('<p class="wordmark">Acme Photos</p>');
    expect(page).toContain(BRAND);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM digest_subscribers WHERE token = ?").bind(token).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });

  it("keeps our look on the main address", async () => {
    const token = await subscribe(ids.personal!, "leaving-personal@example.com");
    const page = await (await exports.default.fetch(`${MAIN}/unsubscribe/${token}`)).text();
    expect(page).toContain('<p class="wordmark">Photos</p>');
    expect(page).not.toContain(BRAND);
  });
});
