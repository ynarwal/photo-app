import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { FREE_LIMIT } from "../src/features/plans";

const ORIGIN = "https://example.com";
const COMPANY_ORIGIN = "https://photos.acme.test";
const HOST = "link-host@example.com";
const LINK = 'href="/host/new"';
const PERSONAL = "c1".repeat(16);
const EMPTY = "c2".repeat(16);
const COMPANY = "c3".repeat(16);

async function makeEvent(token: string, siteId: number | null, photos: number): Promise<number> {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES (?, 'Party', '2026-06-01', ?, ?, 'guests_50', ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), siteId)
    .first<{ id: number }>();
  for (let n = 0; n < photos; n++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)")
      .bind(crypto.randomUUID(), event!.id, Date.now() + n)
      .run();
  }
  return event!.id;
}

async function open(path: string, cookie = "guest_name=Ann", origin = ORIGIN): Promise<string> {
  return (await exports.default.fetch(`${origin}${path}`, { headers: { cookie } })).text();
}

let personalId = 0;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("link-session"), HOST, Date.now() + 3600_000).run();
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', ?) RETURNING id").bind(Date.now()).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(COMPANY_ORIGIN).hostname, site!.id).run();
  personalId = await makeEvent(PERSONAL, null, 1);
  await makeEvent(EMPTY, null, 0);
  await makeEvent(COMPANY, site!.id, 1);
});

it("lets a guest create an event from under the photos and from the Your name sheet, in a new tab", async () => {
  const page = await open(`/e/${PERSONAL}`);
  const link = '<a class="create-event" href="/host/new" target="_blank" rel="noopener">Create an event</a>';
  expect(page.split(LINK)).toHaveLength(3);
  const invitation = page.slice(page.indexOf('<section id="create-event" class="needs-photos"'), page.indexOf("</main>"));
  expect(page.indexOf(invitation)).toBeGreaterThan(page.indexOf('id="grid-end"'));
  expect(invitation).toMatch(/^<section id="create-event" class="needs-photos" aria-labelledby="create-event-title">/);
  expect(invitation).toContain('<a class="start" href="/host/new" target="_blank" rel="noopener">Create an event</a>');
  const sheet = page.slice(page.indexOf('<dialog id="me-sheet"'), page.indexOf("</dialog>", page.indexOf('<dialog id="me-sheet"')));
  expect(sheet).toContain(link);
});

it("keeps the link off an empty event's first screen", async () => {
  expect(await open(`/e/${EMPTY}`)).toContain('<section id="create-event" class="needs-photos" hidden');
});

it("says what a new event costs, from the free limit itself, and links to how it works in a new tab", async () => {
  const page = await open(`/e/${PERSONAL}`);
  expect(page).toContain(`<p>Make a page like this for your own event. It’s free for up to ${FREE_LIMIT} guests.</p>`);
  expect(page).toContain('<a class="how" href="/" target="_blank" rel="noopener">See how it works</a>');
});

it("shows drawn photos from the sample in the invitation, never the event's own", async () => {
  const page = await open(`/e/${PERSONAL}`);
  const fan = page.slice(page.indexOf('<div class="fan"'), page.indexOf('<h2 id="create-event-title"'));
  const photos = [...fan.matchAll(/<img src="([^"]+)" alt="" width="72" height="72" loading="lazy"/g)].map((match) => match[1] ?? "");
  expect(photos).toHaveLength(3);
  for (const photo of photos) {
    expect(photo).toMatch(/^\/e\/demo\/photos\//);
    const response = await exports.default.fetch(`${ORIGIN}${photo}`);
    expect(response.status, photo).toBe(200);
    expect(response.headers.get("content-type"), photo).toBe("image/svg+xml");
    await response.body?.cancel();
  }
});

it("never shows the link to the host, in the guest preview or on a company's event", async () => {
  expect(await open(`/e/${PERSONAL}`, "session=link-session")).not.toContain(LINK);
  expect(await open(`/e/${PERSONAL}?preview=1`, "session=link-session")).not.toContain(LINK);
  const company = await open(`/e/${COMPANY}`, "guest_name=Ann", COMPANY_ORIGIN);
  expect(company).toContain('id="grid-end"');
  expect(company).not.toContain(LINK);
  expect(await open(`/e/${PERSONAL}`, "session=link-session")).not.toContain("Planning something too?");
  expect(company).not.toContain("Planning something too?");
});

it("says 1 photo, not 1 photos, to guests and the host", async () => {
  const one = '<span class="count-word" aria-hidden="true">photo</span>';
  expect(await open(`/e/${PERSONAL}`)).toContain(one);
  expect(await open(`/host/events/${personalId}`, "session=link-session")).toContain(one);
});

it("lets the host of a past event download its photos and offers the zip link once, in the event page's download panel", async () => {
  const page = await open(`/e/${PERSONAL}`, "session=link-session");
  const panel = page.indexOf('<dialog id="download-sheet"');
  const download = page.indexOf(`<a id="download-start" class="button" href="/e/${PERSONAL}/photos.zip" download>`);
  expect(download).toBeGreaterThan(panel);
  expect(page.indexOf("Email me a zip link")).toBeGreaterThan(download);
  expect(page.split("Email me a zip link")).toHaveLength(2);
});

it("shows no download card on the Share page, before the day or after it, and offers the zip link before the day too", async () => {
  for (const date of ["2026-06-01", "2999-01-01"]) {
    await env.DB.prepare("UPDATE events SET event_date = ? WHERE id = ?").bind(date, personalId).run();
    const share = await open(`/host/events/${personalId}`, "session=link-session");
    expect(share).toContain('id="share"');
    expect(share, date).not.toContain("photos.zip");
    expect(share, date).not.toContain("Email me a zip link");
    expect((await open(`/e/${PERSONAL}`, "session=link-session")).split("Email me a zip link"), date).toHaveLength(2);
  }
});

it("puts the Guestbook tab before the host's own albums", async () => {
  await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Ceremony', ?)").bind(personalId, Date.now()).run();
  const page = await open(`/e/${PERSONAL}`);
  const guestbook = page.indexOf('id="guestbook-tab"');
  expect(guestbook).toBeGreaterThan(0);
  expect(guestbook).toBeLessThan(page.indexOf("Ceremony</button>"));
});
