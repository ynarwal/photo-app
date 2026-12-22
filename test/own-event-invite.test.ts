import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { SHARE_ORIGIN } from "../src/core/html";

const MAIN = "https://example.com";
const ACME = "https://photos.acme.test";
const HOST_EMAIL = "own-event-host@example.com";
const HOST_SESSION = "session=own-event-host";
const WITH_PHOTOS = "a1".repeat(16);
const NO_PHOTOS = "a2".repeat(16);
const COMPANY_PAID = "a3".repeat(16);
const COMPANY_UNPAID = "a4".repeat(16);
const LINK = `<a href="${SHARE_ORIGIN}/" target="_blank" rel="noopener">Create an event like this</a>`;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(token: string, plan: string, siteId: number | null, hasPhoto: boolean): Promise<void> {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES (?, 'Party', '2026-06-01', ?, ?, ?, ?) RETURNING id")
    .bind(HOST_EMAIL, token, Date.now(), plan, siteId)
    .first<{ id: number }>();
  if (!hasPhoto) return;
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, 'Bea', 'g1', 'image/jpeg', 1, 1)")
    .bind(crypto.randomUUID(), event!.id)
    .run();
}

async function eventPage(origin: string, token: string, cookie = "guest_name=Ann"): Promise<string> {
  const response = await exports.default.fetch(`${origin}/e/${token}`, { headers: { cookie, accept: "text/html" }, redirect: "manual" });
  expect(response.status).toBe(200);
  const page = await response.text();
  expect(page).toContain('id="grid-end"');
  return page;
}

beforeAll(async () => {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', ?) RETURNING id").bind(Date.now()).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(ACME).hostname, site!.id).run();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(HOST_SESSION.replace("session=", "")), HOST_EMAIL, Date.now() + 3600_000)
    .run();
  await makeEvent(WITH_PHOTOS, "free", null, true);
  await makeEvent(NO_PHOTOS, "free", null, false);
  await makeEvent(COMPANY_PAID, "guests_50", site!.id, true);
  await makeEvent(COMPANY_UNPAID, "free", site!.id, true);
});

it("ends a guest's page with a link to make their own event, in a new tab and without the event's address", async () => {
  const page = await eventPage(MAIN, WITH_PHOTOS);
  expect(page).toContain(`<p id="own-event" class="needs-photos">Planning something? ${LINK}</p>`);
  expect(page.indexOf('id="own-event"')).toBeGreaterThan(page.indexOf('id="digest"'));
});

it("waits for the first photo before showing the link", async () => {
  expect(await eventPage(MAIN, NO_PHOTOS)).toMatch(/<p id="own-event" class="needs-photos" hidden(="")?>/);
});

it("doesn't show the link to the host", async () => {
  const page = await eventPage(MAIN, WITH_PHOTOS, HOST_SESSION);
  expect(page).toContain("Viewing as guest");
  expect(page).not.toContain('id="own-event"');
});

it("never shows the link on a company's event, paid or not", async () => {
  for (const token of [COMPANY_PAID, COMPANY_UNPAID]) expect(await eventPage(ACME, token)).not.toContain('id="own-event"');
});

it("leaves the link off the sample event, which has its own Create an event button", async () => {
  const page = await (await exports.default.fetch(`${MAIN}/demo`)).text();
  expect(page).toContain('id="demo-end"');
  expect(page).not.toContain('id="own-event"');
});
