import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "../src";
import { emailBody } from "../src/core/email";
import { hashToken } from "../src/core/host-session";
import { emailHostAboutFlag } from "../src/features/ai-check/flag-email";
import { emailHostAtLimits, emailHostNearPhotoLimit } from "../src/features/plans/limits";
import { PHOTO_LIMITS } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const HOST = "email-cover@example.com";
const COOKIE = "session=email-cover-session";
const SHARE_ORIGIN = "http://localhost:8787";

type TestEvent = { id: number; token: string; cover: string; others: string[] };
type Email = { subject: string; html: string; text: string };

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("email-cover-session"), HOST, Date.now() + 3600_000).run();
});
beforeEach(async () => {
  await env.DB.batch(["digest_subscribers", "photos", "event_guests", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
afterEach(() => vi.restoreAllMocks());

async function addPhoto(eventId: number, ageMs: number): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at, width, height) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?, ?, 4000, 3000)")
    .bind(id, eventId, Date.now() - ageMs, Date.now() - ageMs)
    .run();
  for (const kind of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, new Uint8Array([1, 2, 3]));
  return id;
}

// An event with a cover that every email about an event is due for.
async function makeEvent(): Promise<TestEvent> {
  const now = Date.now();
  const token = crypto.randomUUID().replaceAll("-", "");
  const date = new Date(now - 26 * DAY).toISOString().slice(0, 10);
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Nan’s \"big\" party', ?, ?, ?, ?, 'guests_25') RETURNING id")
    .bind(HOST, date, token, now - 40 * DAY, now + 8 * DAY)
    .first<{ id: number }>();
  const id = row!.id;
  const cover = await addPhoto(id, 1000);
  const others = [];
  for (let age = 2; age <= 6; age++) others.push(await addPhoto(id, age * 1000));
  await env.DB.batch([
    env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(cover, id),
    env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'guest@example.com', ?, 0, 0)").bind(id, crypto.randomUUID().replaceAll("-", "")),
    env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 26) INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ?, 'guest-' || i, i FROM n").bind(id),
  ]);
  return { id, token, cover, others };
}

async function fillWithPhotos({ id }: TestEvent): Promise<void> {
  await env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2) INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'crowd-' || i, ?1, 'Guest', 'image/jpeg', 0 FROM n")
    .bind(id, PHOTO_LIMITS.guests_25)
    .run();
}

const GUEST_EMAILS = {
  "new photos": () => runDigests(env),
  highlights: () => runRecaps(env),
};
const HOST_EMAILS = {
  "the summary": () => runHostSummaries(env),
  "the expiry warning": () => runExpiry(env),
  "the download link": ({ id }: TestEvent) => exports.default.fetch(`${ORIGIN}/host/events/${id}/download-link`, { method: "POST", headers: { cookie: COOKIE, origin: ORIGIN }, redirect: "manual" }),
  "too many guests": ({ id }: TestEvent) => emailHostAtLimits(env, id),
  "a flagged photo": ({ id }: TestEvent) => emailHostAboutFlag(env, id, "violence"),
  "nearly out of room": async (event: TestEvent) => {
    await fillWithPhotos(event);
    await emailHostNearPhotoLimit(env, event.id, "guests_25");
  },
};
const EMAILS: Record<string, (event: TestEvent) => Promise<unknown>> = { ...GUEST_EMAILS, ...HOST_EMAILS };

async function send(kind: string, event: TestEvent, isDelivered = true): Promise<Email[]> {
  const sent = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: isDelivered ? 200 : 500 }));
  await EMAILS[kind]!(event);
  const emails = sent.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Email);
  sent.mockRestore();
  return emails;
}

async function resizeCover({ cover }: TestEvent, width: number | null, height: number | null): Promise<void> {
  await env.DB.prepare("UPDATE photos SET width = ?, height = ? WHERE id = ?").bind(width, height, cover).run();
}

function coverImage(html: string): { width: string; height: string; style: string } | null {
  const [, width, height, style] = /<img src="[^"]*\/display" width="(\d+)" height="(\d+)"[^>]*style="([^"]*)"/.exec(html) ?? [];
  return width !== undefined && height !== undefined && style !== undefined ? { width, height, style } : null;
}

const photoLinks = (html: string) => [...html.matchAll(/\/photos\/([0-9a-f-]{36})\/(\w+)/g)].map(([, id, kind]) => `${id} ${kind}`);

describe("the cover in emails about an event", () => {
  it.each(Object.keys(EMAILS))("is across the top of the email about %s, and loads without a cookie", async (kind) => {
    const event = await makeEvent();
    const emails = await send(kind, event);
    expect(emails.length).toBeGreaterThan(0);
    for (const { html, text } of emails) {
      const images = [...html.matchAll(/<img src="([^"]+)"[^>]*alt="([^"]*)"/g)];
      expect(images[0]?.slice(1)).toEqual([`${SHARE_ORIGIN}/e/${event.token}/photos/${event.cover}/display`, "Cover photo of Nan’s &#34;big&#34; party"]);
      expect(html.indexOf(images[0]![0]), "above the event's name").toBeLessThan(html.indexOf(">Nan’s &#34;big&#34; party</td>"));
      expect(text).not.toContain("/photos/");
      for (const [, url] of images) {
        const response = await exports.default.fetch(url!.replace(SHARE_ORIGIN, ORIGIN), { redirect: "manual" });
        expect([response.status, response.headers.get("content-type")], url).toEqual([200, "image/jpeg"]);
        await response.arrayBuffer();
      }
    }
  });

  // Outlook goes by the attributes alone. Gmail drops the styles that crop, so there must be none to drop.
  it.each([
    ["a wide photo", 4000, 3000, 600, 450],
    ["a panorama", 9000, 1500, 600, 100],
    ["a photo just wide enough", 1200, 1000, 600, 500],
    ["a photo just too narrow for that", 1190, 1000, 381, 320],
    ["a square photo", 2000, 2000, 320, 320],
    ["an upright photo", 3000, 4000, 240, 320],
    ["a very tall photo", 1000, 8000, 40, 320],
  ])("shows %s whole and never tall", async (_kind, width, height, shownWidth, shownHeight) => {
    const event = await makeEvent();
    await resizeCover(event, width, height);
    const [email] = await send("the summary", event);
    const image = coverImage(email!.html);
    expect(image).toMatchObject({ width: String(shownWidth), height: String(shownHeight) });
    expect(image!.style, "still fits a phone narrower than the photo").toContain(`width:100%;max-width:${shownWidth}px;height:auto;margin:0 auto;`);
    expect(image!.style).not.toMatch(/aspect-ratio|object-fit/);
  });

  it.each([
    ["no size", null, null],
    ["half a size", 4000, null],
    ["an empty size", 0, 3000],
  ])("is left out when the photo has %s, and stays in the row of photos", async (_kind, width, height) => {
    const event = await makeEvent();
    await resizeCover(event, width, height);
    const [email] = await send("new photos", event);
    expect(photoLinks(email!.html)).toEqual([event.cover, ...event.others.slice(0, 3)].map((id) => `${id} thumb`));
  });

  it.each(["new photos", "highlights"])("leaves the cover out of the row of photos in the email about %s", async (kind) => {
    const event = await makeEvent();
    const [email] = await send(kind, event);
    expect(photoLinks(email!.html)).toEqual([`${event.cover} display`, ...event.others.slice(0, 4).map((id) => `${id} thumb`)]);
  });

  it.each(["new photos", "highlights"])("keeps that photo in the row of the email about %s when there is no cover", async (kind) => {
    const event = await makeEvent();
    await env.DB.prepare("UPDATE events SET cover_photo_id = NULL WHERE id = ?").bind(event.id).run();
    const [email] = await send(kind, event);
    expect(photoLinks(email!.html)).toEqual([event.cover, ...event.others.slice(0, 3)].map((id) => `${id} thumb`));
  });

  const PRIVATE: Record<string, string> = {
    "has a password": "UPDATE events SET password_hash = 'hash', password_salt = 'salt' WHERE id = ?1",
    "is invite-only": "UPDATE events SET invite_only = 1 WHERE id = ?1",
    "hides its photos until a time that is still to come": `UPDATE events SET reveal_mode = 'at', reveal_at = ${Date.now() + DAY} WHERE id = ?1`,
    "hides its photos until the host shows them": "UPDATE events SET reveal_mode = 'host', reveal_at = NULL WHERE id = ?1",
  };
  describe.each(Object.keys(PRIVATE))("when the event %s", (why) => {
    it.each(Object.keys(EMAILS))("the email about %s links no photo at all", async (kind) => {
      const event = await makeEvent();
      await env.DB.prepare(PRIVATE[why]!).bind(event.id).run();
      const emails = await send(kind, event);
      const waitsForReveal = kind in GUEST_EMAILS && why.startsWith("hides");
      expect(emails.length > 0, "whether it is sent").toBe(!waitsForReveal);
      for (const { html, text } of emails) {
        expect(html).not.toContain("<img");
        expect(html + text).not.toContain("/photos/");
      }
    });
  });

  it("comes back once the photos are revealed", async () => {
    const event = await makeEvent();
    await env.DB.prepare("UPDATE events SET reveal_mode = 'at', reveal_at = ? WHERE id = ?").bind(Date.now() - 1000, event.id).run();
    expect(photoLinks((await send("the download link", event))[0]!.html)).toEqual([`${event.cover} display`]);
  });

  it.each([
    ["was deleted since", "DELETE FROM photos WHERE id = ?1"],
    ["waits for approval", "UPDATE photos SET approved = 0 WHERE id = ?1"],
    ["is held for an upgrade", "UPDATE photos SET held = 1 WHERE id = ?1"],
  ])("is never a photo that %s", async (_why, change) => {
    for (const kind of Object.keys(EMAILS)) {
      const event = await makeEvent();
      await env.DB.prepare(change).bind(event.cover).run();
      const emails = await send(kind, event);
      expect(emails.length, kind).toBeGreaterThan(0);
      for (const { html, text } of emails) expect(html + text, kind).not.toContain(event.cover);
      await env.DB.batch(["digest_subscribers", "photos", "event_guests", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    }
  });

  it("is never on a company's email, which keeps its own header", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<{ id: number }>();
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, HOST).run();
    for (const kind of Object.keys(HOST_EMAILS)) {
      const event = await makeEvent();
      await env.DB.prepare("UPDATE events SET site_id = ? WHERE id = ?").bind(site!.id, event.id).run();
      const emails = await send(kind, event);
      expect(emails.length, kind).toBeGreaterThan(0);
      for (const { html } of emails) expect(html, kind).not.toContain("<img");
      await env.DB.batch(["digest_subscribers", "photos", "event_guests", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
    }
  });

  it("reads the same with images blocked: the name, the words and the button are all text", async () => {
    const [email] = await send("the summary", await makeEvent());
    const words = email!.html.replace(/<title>.*?<\/title>/, "").replace(/<div style="display:none.*?<\/div>/, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    expect(words).toMatch(/^Nan’s &#34;big&#34; party .*6 photos came in.*See the event .*Download a zip/);
  });

  it("is not in an email without one, such as sign-in", () => {
    const { html } = emailBody({ preheader: "Sign in", paragraphs: ["Tap to sign in."], button: { label: "Sign in", url: `${ORIGIN}/login` } });
    expect(html).not.toContain("<img");
  });
});

describe("when the cover can't be looked up", () => {
  it.each(Object.keys(EMAILS))("the email about %s is sent without it, and the log names the event once", async (kind) => {
    const event = await makeEvent();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const prepare = env.DB.prepare.bind(env.DB);
    vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
      if (sql.includes("JOIN photos ON photos.id = cover_photo_id")) throw new Error("database is busy");
      return prepare(sql);
    });
    const [email, ...more] = await send(kind, event);
    expect(email!.html).toContain("Nan’s &#34;big&#34; party</td>");
    expect(email!.html).not.toContain("Cover photo of");
    expect(logged.mock.calls).toEqual([email, ...more].map(() => [`email cover for event ${event.id} failed: database is busy`]));
  });

  it("the same goes for a photo row that makes no sense", async () => {
    const event = await makeEvent();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await env.DB.prepare("UPDATE events SET reveal_at = 'soon' WHERE id = ?").bind(event.id).run();
    const [email] = await send("the download link", event);
    expect(email!.html).not.toContain("<img");
    expect(logged.mock.calls).toEqual([[`email cover for event ${event.id} failed: A cover photo row is malformed`]]);
  });
});
