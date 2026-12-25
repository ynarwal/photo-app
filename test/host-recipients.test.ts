import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendHostEmail } from "../src/core/host-email";
import { emailHostAboutFlag } from "../src/features/ai-check/flag-email";
import { emailHostAtLimits, emailHostNearPhotoLimit } from "../src/features/plans/limits";
import { PHOTO_LIMITS } from "../src/features/plans/tiers";
import { runExpiry, runHostSummaries } from "../src";

const DAY = 24 * 60 * 60 * 1000;
const LEFT = "left@example.com";
const ANN = "ann-recipient@example.com";
const BOB = "bob-recipient@example.com";
const MESSAGE = { subject: "Hello", text: "Hello" };

afterEach(() => vi.restoreAllMocks());

async function companyWith(members: string[]): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 0) RETURNING id").first<{ id: number }>();
  for (const email of members) await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 0)").bind(site!.id, email).run();
  return site!.id;
}

async function makeEvent(siteId: number | null, { plan = "guests_25", createdAt = Date.now(), date = "2026-06-01" } = {}): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES (?, 'Recipients', ?, ?, ?, ?, ?) RETURNING id")
    .bind(LEFT, date, crypto.randomUUID().replaceAll("-", ""), createdAt, plan, siteId)
    .first<{ id: number }>();
  return row!.id;
}

function mockEmail() {
  const sent: string[][] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    sent.push([JSON.parse(String(init?.body)).to].flat());
    return new Response("{}", { status: 200 });
  });
  return sent;
}

async function addGuests(eventId: number, count: number) {
  await env.DB.batch(Array.from({ length: count }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, `g${i}`, i)));
}

async function addPhoto(eventId: number, createdAt: number) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, 'Guest', 'g1', 'image/jpeg', ?)").bind(crypto.randomUUID(), eventId, createdAt).run();
}

describe("who gets an event's own emails", () => {
  it("is the creator of a personal event", async () => {
    const sent = mockEmail();
    expect(await sendHostEmail(env, "host-summary", await makeEvent(null), MESSAGE)).toBe(true);
    expect(sent).toEqual([[LEFT]]);
  });

  it("is only the creator of a company event while they are a member", async () => {
    const sent = mockEmail();
    await sendHostEmail(env, "host-summary", await makeEvent(await companyWith([LEFT, ANN])), MESSAGE);
    expect(sent).toEqual([[LEFT]]);
  });

  it("is every current member, and never the creator, once the creator has left the company", async () => {
    const sent = mockEmail();
    await sendHostEmail(env, "host-summary", await makeEvent(await companyWith([ANN, BOB])), MESSAGE);
    expect(sent.map((to) => to.sort())).toEqual([[ANN, BOB]]);
  });

  it("is nobody when the company has no members, and that is not a failure to try again", async () => {
    const sent = mockEmail();
    expect(await sendHostEmail(env, "host-summary", await makeEvent(await companyWith([])), MESSAGE)).toBe(true);
    expect(sent).toEqual([]);
  });
});

describe("every email about a company event whose creator was removed", () => {
  it("goes to the member who is left", async () => {
    const now = Date.now();
    const site = await companyWith([ANN]);
    const sent = mockEmail();
    const sentBy = async (send: () => Promise<unknown>) => {
      sent.length = 0;
      await send();
      return [...sent];
    };

    const flagged = await makeEvent(site);
    expect(await sentBy(() => emailHostAboutFlag(env, flagged, "nudity"))).toEqual([[ANN]]);

    const free = await makeEvent(site, { plan: "free" });
    await addGuests(free, 11);
    expect(await sentBy(() => emailHostAtLimits(env, free))).toEqual([[ANN], [ANN]]);

    const paid = await makeEvent(site);
    await addGuests(paid, 26);
    expect(await sentBy(() => emailHostAtLimits(env, paid))).toEqual([[ANN]]);

    const crowded = await makeEvent(site);
    await env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2) INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'crowd-' || i, ?1, 'Guest', 'image/jpeg', ?3 FROM n").bind(crowded, PHOTO_LIMITS.guests_25, now).run();
    expect(await sentBy(() => emailHostNearPhotoLimit(env, crowded, "guests_25"))).toEqual([[ANN]]);

    const date = new Date(now - 2 * DAY).toISOString().slice(0, 10);
    const ended = await makeEvent(site, { createdAt: now - 10 * DAY, date });
    await addPhoto(ended, now - DAY);
    expect(await sentBy(() => runHostSummaries(env, now))).toEqual([[ANN]]);

    await makeEvent(site, { createdAt: now - 81 * DAY });
    const warnings = await sentBy(() => runExpiry(env, now));
    expect(warnings.length).toBeGreaterThan(0);
    expect(new Set(warnings.flat())).toEqual(new Set([ANN]));
  });
});
