import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseEventDates } from "../src/features/host-home/event-dates";
import { sampleEvent } from "../src/features/demo/views";
import { formatEventDate, formatEventDates, runHostSummaries, runRecaps } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const HOST = "weekend@example.com";
const GUEST = "weekend-guest@example.com";
const COOKIE = "session=weekend";
const RANGE = "12 to 14 Mar 2031";

const dateIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

beforeEach(async () => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("weekend"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + DAY).run();
  for (const table of ["photos", "digest_subscribers", "events"]) await env.DB.prepare(`DELETE FROM ${table}`).run();
});

type EventColumns = { date?: string; endDate?: string | null; createdAt?: number };

async function makeEvent({ date = "2031-03-12", endDate = "2031-03-14", createdAt = Date.now() }: EventColumns = {}) {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, end_date, share_token, created_at, expires_at, plan) VALUES (?, 'Lake trip', ?, ?, ?, ?, ?, 'guests_50') RETURNING id",
  )
    .bind(HOST, date, endDate, token, createdAt, Date.now() + 300 * DAY)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

const get = async (path: string, cookie = COOKIE) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
const post = (path: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams(fields), headers: { cookie: COOKIE }, redirect: "manual" });
const datesOf = (id: number | string) => env.DB.prepare("SELECT event_date, end_date FROM events WHERE id = ?").bind(id).first();

describe("parseEventDates", () => {
  it.each([
    { given: "no end date", endDate: "", saved: null },
    { given: "the day it starts", endDate: "2027-02-27", saved: null },
    { given: "the next day", endDate: "2027-02-28", saved: "2027-02-28" },
    { given: "14 days after", endDate: "2027-03-13", saved: "2027-03-13" },
  ])("takes $given", ({ endDate, saved }) => {
    expect(parseEventDates("2027-02-27", endDate)).toEqual({ date: "2027-02-27", endDate: saved });
  });

  it.each([
    { given: "the day before it starts", endDate: "2027-02-26", error: "The event can’t end before it starts." },
    { given: "15 days after", endDate: "2027-03-14", error: "The event can end up to 14 days after it starts." },
    { given: "a day that doesn't exist", endDate: "2027-02-30", error: "Please enter a valid end date." },
  ])("refuses $given", ({ endDate, error }) => {
    expect(parseEventDates("2027-02-27", endDate)).toEqual({ field: "end_date", error });
  });

  it("refuses a start that doesn't exist, whatever the end", () => {
    expect(parseEventDates("2027-02-30", "2027-03-01")).toEqual({ field: "date", error: "Please enter a valid event date." });
  });
});

describe("creating an event that runs for several days", () => {
  it("saves the last day", async () => {
    const created = await post("/host", { name: "Lake trip", date: "2031-03-12", end_date: "2031-03-14" });
    expect(created.status).toBe(303);
    expect(await datesOf(created.headers.get("location")!.split("/").pop()!)).toEqual({ event_date: "2031-03-12", end_date: "2031-03-14" });
  });

  it.each([{ fields: {} }, { fields: { end_date: "" } }, { fields: { end_date: "2031-03-12" } }])("saves an event on one day for $fields", async ({ fields }) => {
    const created = await post("/host", { name: "Party", date: "2031-03-12", ...fields });
    expect(await datesOf(created.headers.get("location")!.split("/").pop()!)).toEqual({ event_date: "2031-03-12", end_date: null });
  });

  it("shows the form again with what was typed and the reason beside the end date", async () => {
    const refused = await post("/host", { name: "Lake trip", date: "2031-03-12", end_date: "2031-03-01" });
    expect(refused.status).toBe(400);
    const page = await refused.text();
    expect(page).toMatch(/<input type="date" name="date" value="2031-03-12" required[^>]*>/);
    expect(page).toMatch(/<input type="date" name="end_date" value="2031-03-01" autofocus[^>]* aria-invalid="true" aria-describedby="end-date-error"/);
    expect(page).toMatch(/<p id="end-date-error" class="field-error" role="alert">\s*The event can’t end before it starts\./);
    expect(page).not.toContain('id="date-error"');
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events").first("n")).toBe(0);
  });

  it("offers only the days from the date typed to 14 days after it when the form comes back", async () => {
    const page = await (await post("/host", { name: "Lake trip", date: "2031-06-10", end_date: "2031-06-30" })).text();
    expect(page).toMatch(/<input type="date" name="end_date" value="2031-06-30"[^>]* min="2031-06-10" max="2031-06-24">/);
  });

  it("offers the field on the page and in the sheet, and doesn't require it", async () => {
    expect(await get("/host/new")).toContain('Ends on (optional) <input type="date" name="end_date" value="" autocomplete="off">');
    expect(await get("/host")).toContain('Ends on (optional) <input type="date" name="end_date" autocomplete="off">');
  });
});

describe("changing the days of an event", () => {
  it("saves the last day, shows it in the form and takes it away again", async () => {
    const { id } = await makeEvent({ endDate: null });
    expect((await post(`/host/events/${id}/details`, { name: "Lake trip", date: "2031-03-12", end_date: "2031-03-14" })).status).toBe(303);
    expect(await datesOf(id)).toEqual({ event_date: "2031-03-12", end_date: "2031-03-14" });
    expect(await get(`/host/events/${id}/settings`)).toContain('Ends on (optional) <input type="date" name="end_date" value="2031-03-14" autocomplete="off" min="2031-03-12" max="2031-03-26">');

    await post(`/host/events/${id}/details`, { name: "Lake trip", date: "2031-03-12", end_date: "" });
    expect(await datesOf(id)).toEqual({ event_date: "2031-03-12", end_date: null });
  });

  it("says why it refuses an end date, and changes nothing", async () => {
    const { id } = await makeEvent();
    const refused = await post(`/host/events/${id}/details`, { name: "Renamed", date: "2031-03-12", end_date: "2031-03-27" });
    expect([refused.status, await refused.text()]).toEqual([400, "The event can end up to 14 days after it starts."]);
    expect(await datesOf(id)).toEqual({ event_date: "2031-03-12", end_date: "2031-03-14" });
  });

  it("moves the expiry to count from the new last day", async () => {
    const { id } = await makeEvent({ date: dateIn(100), endDate: null });
    const expiry = () => env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first("expires_at");
    await post(`/host/events/${id}/details`, { name: "Lake trip", date: dateIn(100), end_date: dateIn(110) });
    expect(await expiry()).toBe(Date.parse(dateIn(110)) + 90 * DAY);
  });
});

describe("where the days are shown", () => {
  it("shows both days on the host's pages, the print kit and the album", async () => {
    const { id, token } = await makeEvent();
    const addPhoto = env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)");
    await env.DB.batch(Array.from({ length: 12 }, () => addPhoto.bind(crypto.randomUUID(), id)));
    expect(await get("/host")).toContain(`<span>${RANGE}</span>`);
    expect(await get(`/host/events/${id}`)).toContain(`<p class="dateline">${RANGE} · `);
    expect(await get(`/host/events/${id}/settings`)).toMatch(new RegExp(`Name and date[\\s\\S]{0,300}${RANGE}`));
    expect(await get(`/host/events/${id}/cards`)).toContain(`<p class="when">${RANGE}</p>`);
    expect(await get(`/e/${token}/album`)).toContain(`${RANGE} · 12 photos`);
  });

  it("shows both days to a guest, before and after they give their name", async () => {
    const { token } = await makeEvent();
    expect(await get(`/e/${token}`, "")).toContain(`<p id="dateline">${RANGE}</p>`);
    expect(await get(`/e/${token}`, "guest_name=Ann")).toMatch(new RegExp(`<p id="dateline">\\s*${RANGE}`));
  });

  it("shows both days on the join screen", async () => {
    const { token } = await makeEvent();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}/name`, { method: "POST", body: new URLSearchParams({ name: " " }) })).text();
    expect(page).toContain("Your name");
    expect(page).toContain(`<p id="dateline">${RANGE}</p>`);
  });

  it("leaves out the year only for dates in the current year", () => {
    const inJune2026 = Date.UTC(2026, 5, 15);
    expect(formatEventDate("2026-06-01", inJune2026)).toBe("Mon 1 Jun");
    expect(formatEventDate("2026-06-01", Date.UTC(2027, 0, 1))).toBe("Mon 1 Jun 2026");
    expect(formatEventDates({ event_date: "2026-06-04", end_date: "2026-06-06" }, inJune2026)).toBe("4 to 6 Jun");
    expect(formatEventDates({ event_date: "2026-06-04", end_date: "2026-06-06" }, Date.UTC(2027, 0, 1))).toBe("4 to 6 Jun 2026");
  });

  it("has the sample event on one day", () => {
    const sample = sampleEvent();
    expect(formatEventDates(sample)).toBe(formatEventDate(sample.event_date));
  });

  it("keeps an event under Upcoming until its last day is over", async () => {
    await makeEvent({ date: dateIn(-1), endDate: dateIn(1) });
    const during = await get("/host");
    expect(during).toContain('aria-label="Upcoming"');
    expect(during).not.toContain('aria-label="Past"');
    await env.DB.prepare("UPDATE events SET event_date = ?, end_date = ?").bind(dateIn(-3), dateIn(-1)).run();
    const after = await get("/host");
    expect(after).toContain('aria-label="Past"');
    expect(after).not.toContain('aria-label="Upcoming"');
  });
});

describe("the emails sent after an event that runs for several days", () => {
  let recipients: string[];
  beforeEach(() => {
    recipients = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      recipients.push((JSON.parse(String(init!.body)) as { to: string }).to);
      return new Response("{}");
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

  async function eventWithPhoto(columns: EventColumns): Promise<number> {
    const { id } = await makeEvent(columns);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', 1, 1)").bind(crypto.randomUUID(), id).run();
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)").bind(id, GUEST, crypto.randomUUID()).run();
    return id;
  }

  it("go out after the last day, not the first", async () => {
    const [first, last] = [dateIn(-4), dateIn(-1)];
    await eventWithPhoto({ date: first, endDate: last, createdAt: daysAfter(first, -10) });
    await runHostSummaries(env, daysAfter(last, 1.4));
    await runRecaps(env, daysAfter(last, 2.9));
    expect(recipients).toEqual([]);
    await runHostSummaries(env, daysAfter(last, 1.6));
    await runRecaps(env, daysAfter(last, 3.1));
    expect(recipients).toEqual([HOST, GUEST]);
  });

  it("tell a host who made the event on its second day how it went", async () => {
    const [first, last] = [dateIn(-4), dateIn(-1)];
    await eventWithPhoto({ date: first, endDate: last, createdAt: daysAfter(first, 2) });
    await runHostSummaries(env, daysAfter(last, 1.6));
    expect(recipients).toEqual([HOST]);
  });

  it("go out again when the host moves only the last day to one still to come", async () => {
    const [first, last] = [dateIn(-3), dateIn(5)];
    const id = await eventWithPhoto({ date: first, endDate: null, createdAt: daysAfter(first, -10) });
    await runHostSummaries(env, daysAfter(first, 30));
    await runRecaps(env, daysAfter(first, 30));
    expect(recipients).toEqual([HOST, GUEST]);
    await post(`/host/events/${id}/details`, { name: "Lake trip", date: first, end_date: last });
    await runHostSummaries(env, daysAfter(last, 1.6));
    await runRecaps(env, daysAfter(last, 3.1));
    expect(recipients).toEqual([HOST, GUEST, HOST, GUEST]);
  });

  it.each([
    { change: "only the name changes", first: 0, last: 0 },
    { change: "only the first day changes", first: -1, last: 0 },
  ])("don't go out twice when $change", async ({ first, last }) => {
    const id = await eventWithPhoto({ date: dateIn(-1), endDate: dateIn(2), createdAt: daysAfter(dateIn(-1), -10) });
    await runHostSummaries(env, daysAfter(dateIn(2), 30));
    await runRecaps(env, daysAfter(dateIn(2), 30));
    await post(`/host/events/${id}/details`, { name: "Renamed", date: dateIn(-1 + first), end_date: dateIn(2 + last) });
    await runHostSummaries(env, daysAfter(dateIn(2), 30));
    await runRecaps(env, daysAfter(dateIn(2), 30));
    expect(recipients).toEqual([HOST, GUEST]);
  });
});
