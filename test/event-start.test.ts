import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { areDatesFixed, hasStarted, notStartedMessage, startWords, TRY_OUT_PHOTOS, triedOutMessage } from "../src/core/event-start";
import worker, { formatEventDate } from "../src/index";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "start@example.com";
const HOST = "session=s-start; guest_name=Maya";
const DAY = 24 * 60 * 60 * 1000;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FIXED = "This event has more than 100 photos, so its dates are fixed.";

const dateIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

type TestEvent = { id: number; token: string; date: string; guest: string };

async function makeEvent(columns: Record<string, string | number | null> = {}): Promise<TestEvent> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const all = { host_email: HOST_EMAIL, name: "Lake trip", event_date: dateIn(5), share_token: token, created_at: Date.now(), plan: "guests_50", ...columns };
  const names = Object.keys(all);
  const row = await env.DB.prepare(`INSERT INTO events (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) RETURNING id`).bind(...Object.values(all)).first<{ id: number }>();
  return { id: row!.id, token, date: all.event_date, guest: `guest_name=Cleo; ${await signedGuestCookie(token, crypto.randomUUID())}` };
}

async function fill(event: TestEvent, count: number, durationMs: number | null = null): Promise<void> {
  const add = env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, duration_ms) VALUES (?, ?, 'Maya', 'image/jpeg', 1, ?)");
  await env.DB.batch(Array.from({ length: count }, () => add.bind(crypto.randomUUID(), event.id, durationMs)));
}

async function call(path: string, cookie: string, init: { method?: string; body?: BodyInit } = {}, withEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { redirect: "manual", ...init, headers: { cookie } }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const page = async (path: string, cookie: string) => (await call(path, cookie)).text();
const photoCount = (event: TestEvent) => env.DB.prepare("SELECT COUNT(*) FROM photos WHERE event_id = ?").bind(event.id).first<number>("COUNT(*)");

let size = 100;
function photoForm(): FormData {
  const form = new FormData();
  form.append("original", new File([imageOfSize("image/jpeg", ++size)], "a.jpg", { type: "image/jpeg" }));
  form.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return form;
}
const sendPhoto = (event: TestEvent, cookie: string) => call(`/e/${event.token}/photos`, cookie, { method: "POST", body: photoForm() });

function fieldsForm(fields: Record<string, string | File>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}
const directForm = () => fieldsForm({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2", album: "", width: "40", height: "30" });
const jpeg = (name: string) => new File([imageBytes("image/jpeg", [1])], name, { type: "image/jpeg" });
const clipForm = () => fieldsForm({ type: "video/quicktime", original_bytes: "100", clip_bytes: "50", duration_ms: "12000", width: "1080", height: "1920", album: "", thumb: jpeg("thumb.jpg"), display: jpeg("display.jpg") });

function saveDetails(event: TestEvent, fields: Record<string, string>): Promise<Response> {
  return call(`/host/events/${event.id}/details`, HOST, { method: "POST", body: new URLSearchParams({ name: "Lake trip", date: event.date, ...fields }) });
}
const savedDetails = (event: TestEvent) => env.DB.prepare("SELECT name, event_date, end_date FROM events WHERE id = ?").bind(event.id).first();

beforeAll(async () => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("s-start"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + DAY).run();
});

describe("when an event starts", () => {
  const event = { event_date: "2031-01-02", photos_so_far: 0 };

  it("is 24 hours before midnight UTC of its date, to the millisecond", () => {
    expect(hasStarted(event, Date.UTC(2031, 0, 1) - 1)).toBe(false);
    expect(hasStarted(event, Date.UTC(2031, 0, 1))).toBe(true);
  });

  it.each([
    { place: "Auckland, 13 hours ahead", eveningBefore: "2031-01-01T18:00:00+13:00" },
    { place: "London", eveningBefore: "2031-01-01T18:00:00Z" },
    { place: "Los Angeles, 8 hours behind", eveningBefore: "2031-01-01T18:00:00-08:00" },
  ])("has come by the evening before in $place", ({ eveningBefore }) => {
    expect(hasStarted(event, Date.parse(eveningBefore))).toBe(true);
  });

  it("never ends, so photos can be added until the event expires", () => {
    expect(hasStarted(event, Date.UTC(2032, 0, 1))).toBe(true);
  });

  it("has come for an event with more than 10 photos, whatever its date", () => {
    const longBefore = Date.UTC(2030, 0, 1);
    expect(hasStarted({ ...event, photos_so_far: TRY_OUT_PHOTOS }, longBefore)).toBe(false);
    expect(hasStarted({ ...event, photos_so_far: TRY_OUT_PHOTOS + 1 }, longBefore)).toBe(true);
  });

  it("is said with one day or the whole range", () => {
    const now = Date.UTC(2030, 11, 20);
    expect(startWords({ event_date: "2030-12-28", end_date: null }, now)).toBe("Starts Sat 28 Dec.");
    expect(startWords({ event_date: "2030-12-28", end_date: "2030-12-30" }, now)).toBe("Runs from 28 to 30 Dec.");
  });
});

describe("a guest before the event starts", () => {
  let event: TestEvent;
  beforeEach(async () => {
    event = await makeEvent({ event_date: dateIn(2) });
  });

  it.each([
    { door: "a photo", path: "/photos", body: photoForm },
    { door: "a photo the event already has", path: "/photos/known", body: () => JSON.stringify({ hash: "a".repeat(64) }) },
    { door: "a photo straight to storage", path: "/photos/direct", body: directForm },
    { door: "the end of a photo straight to storage", path: `/photos/direct/${crypto.randomUUID()}`, body: () => "" },
    { door: "a clip", path: "/clips", body: clipForm },
    { door: "the end of a clip", path: `/clips/${crypto.randomUUID()}`, body: () => JSON.stringify({ original: ["a"], clip: ["b"] }) },
    { door: "part of a clip", path: `/clips/${crypto.randomUUID()}/clip/1`, method: "PUT", body: () => "part" },
  ])("can't send $door", async ({ path, method = "POST", body }) => {
    const refused = await call(`/e/${event.token}${path}`, event.guest, { method, body: body() }, DIRECT);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(notStartedMessage({ event_date: event.date, end_date: null }));
    expect(await photoCount(event)).toBe(0);
  });

  it("is told when it starts and when they can add photos", async () => {
    expect(await (await sendPhoto(event, event.guest)).text()).toBe(`This event hasn’t started. It starts ${formatEventDate(event.date)}, and you can add photos from the day before.`);
  });

  it("sees when it starts in place of the buttons, and can still look and write in the guestbook", async () => {
    await fill(event, 1);
    const html = await page(`/e/${event.token}`, event.guest);
    expect(html).toContain(`<strong>Starts ${formatEventDate(event.date)}.</strong> You can add photos from the day before.`);
    expect(html).toMatch(/<button[^>]* id="add"[^>]* hidden/);
    expect(html).toMatch(/<button[^>]* id="camera"[^>]* hidden/);
    expect(html).toContain("Photo by Maya");
    const wrote = await call(`/e/${event.token}/guestbook`, event.guest, { method: "POST", body: JSON.stringify({ body: "Can’t wait" }) });
    expect(wrote.status).toBeLessThan(400);
  });

  it("isn't asked to tap a button that isn't there, or shown the photo challenges", async () => {
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'First dance', 1, 1)").bind(event.id).run();
    const html = await page(`/e/${event.token}`, event.guest);
    expect(html).toContain("Photos will appear here.");
    expect(html).not.toContain("Tap the + button");
    expect(html).not.toContain('id="challenges"');
    expect(await page(`/e/${event.token}`, HOST)).toContain('id="challenges"');
  });

  it("is told by the check for new photos that it still hasn't started", async () => {
    const listing = async () => (await call(`/e/${event.token}/slideshow/photos`, event.guest)).json();
    expect(await listing()).toMatchObject({ isBeforeStart: true });
    await env.DB.prepare("UPDATE events SET event_date = ? WHERE id = ?").bind(dateIn(0), event.id).run();
    expect(await listing()).not.toHaveProperty("isBeforeStart");
  });
});

describe("a guest once the event has started", () => {
  it.each([
    { when: "the day before", columns: { event_date: dateIn(1) } },
    { when: "on the day", columns: { event_date: dateIn(0) } },
    { when: "after its last day", columns: { event_date: dateIn(-9), end_date: dateIn(-6) } },
  ])("adds photos $when", async ({ columns }) => {
    const event = await makeEvent(columns);
    expect((await sendPhoto(event, event.guest)).status).toBe(201);
    const html = await page(`/e/${event.token}`, event.guest);
    expect(html).not.toContain('id="before-start"');
    expect(html).not.toMatch(/<button[^>]* id="add"[^>]* hidden/);
  });

  it("adds photos to an event that holds more than 10, though its date is still to come", async () => {
    const event = await makeEvent();
    await fill(event, 10);
    expect((await sendPhoto(event, event.guest)).status).toBe(403);
    await fill(event, 1);
    expect((await sendPhoto(event, event.guest)).status).toBe(201);
    expect(await page(`/e/${event.token}`, event.guest)).not.toContain('id="before-start"');
  });
});

describe("the host before the event starts", () => {
  it("adds 10 photos, and the 11th is refused with what to do", async () => {
    const event = await makeEvent();
    await fill(event, 9);
    expect((await sendPhoto(event, HOST)).status).toBe(201);
    const refused = await sendPhoto(event, HOST);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(`This event hasn’t started, so it holds up to 10 photos. It starts ${formatEventDate(event.date)}. To add more now, change the date to today in Edit event.`);
    expect(await photoCount(event)).toBe(10);
  });

  it("can't start the event early by sending many photos at once", async () => {
    const event = await makeEvent();
    await fill(event, 8);
    const sent = await Promise.all(Array.from({ length: 5 }, () => sendPhoto(event, HOST)));
    expect(sent.map((response) => response.status).sort()).toEqual([201, 201, 403, 403, 403]);
    expect(await photoCount(event)).toBe(10);
  });

  it("holds 10 when photos go straight to storage", async () => {
    const event = await makeEvent();
    await fill(event, 9);
    const start = () => call(`/e/${event.token}/photos/direct`, HOST, { method: "POST", body: directForm() }, DIRECT);
    expect((await start()).status).toBe(201);
    const refused = await start();
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(triedOutMessage({ event_date: event.date, end_date: null }));
  });

  it("tries out one clip, which counts as 10 photos, only while there are no photos", async () => {
    const start = (event: TestEvent) => call(`/e/${event.token}/clips`, HOST, { method: "POST", body: clipForm() });
    const empty = await makeEvent();
    expect((await start(empty)).status).toBe(201);
    const withPhoto = await makeEvent();
    await fill(withPhoto, 1);
    const refused = await start(withPhoto);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("A video counts as 10 photos, and this event holds up to 10 until it starts");
    expect((await sendPhoto(withPhoto, HOST)).status).toBe(201);
  });

  it("adds as many as the plan holds after changing the date to today, and so can guests", async () => {
    const event = await makeEvent();
    await fill(event, 10);
    expect((await sendPhoto(event, HOST)).status).toBe(403);
    expect((await saveDetails(event, { date: dateIn(0) })).status).toBe(303);
    expect((await sendPhoto(event, HOST)).status).toBe(201);
    expect((await sendPhoto(event, event.guest)).status).toBe(201);
  });

  it("sees when it starts and the 10 photos to try it out on the event's page, until it starts", async () => {
    const event = await makeEvent();
    const before = await page(`/host/events/${event.id}`, HOST);
    expect(before).toContain('id="not-started"');
    expect(before).toContain(`Starts ${formatEventDate(event.date)}.`);
    expect(before).toContain("Guests can add photos from the day before. Until then only you can, up to 10 to try it out.");
    expect(await page(`/e/${event.token}`, HOST)).not.toContain('id="before-start"');
    expect(await page(`/e/${event.token}?preview=1`, HOST)).toContain('id="before-start"');
    await saveDetails(event, { date: dateIn(0) });
    expect(await page(`/host/events/${event.id}`, HOST)).not.toContain('id="not-started"');
  });

  it("isn't told about guests adding photos when only the host can", async () => {
    const event = await makeEvent({ just_me: 1 });
    expect(await page(`/host/events/${event.id}`, HOST)).toContain("Until the day before, you can add up to 10 photos to try it out.");
    expect(await page(`/e/${event.token}`, event.guest)).not.toContain('id="before-start"');
    const refused = await sendPhoto(event, event.guest);
    expect(await refused.text()).toBe("Only the host can add photos to this event.");
  });
});

describe("the dates of an event with more than 100 photos", () => {
  const RANGE = { event_date: dateIn(5), end_date: dateIn(7) };

  it("are fixed from the 101st photo", () => {
    expect(areDatesFixed({ photos_so_far: 100 })).toBe(false);
    expect(areDatesFixed({ photos_so_far: 101 })).toBe(true);
  });

  it.each([
    { change: "a later start", fields: { date: dateIn(6), end_date: RANGE.end_date } },
    { change: "an earlier start", fields: { date: dateIn(4), end_date: RANGE.end_date } },
    { change: "a later last day", fields: { end_date: dateIn(8) } },
    { change: "an earlier last day", fields: { end_date: dateIn(6) } },
    { change: "no last day", fields: { end_date: "" } },
  ])("refuse $change and save nothing", async ({ fields }) => {
    const event = await makeEvent(RANGE);
    await fill(event, 101);
    const refused = await saveDetails(event, { name: "New name", ...fields });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe(FIXED);
    expect(await savedDetails(event)).toEqual({ name: "Lake trip", ...RANGE });
  });

  it("stay put while the name changes", async () => {
    const event = await makeEvent(RANGE);
    await fill(event, 101);
    expect((await saveDetails(event, { name: "New name", end_date: RANGE.end_date })).status).toBe(303);
    expect(await savedDetails(event)).toEqual({ name: "New name", ...RANGE });
  });

  it("move freely, both ways, with 100 photos", async () => {
    const event = await makeEvent(RANGE);
    await fill(event, 100);
    for (const [start, end] of [[9, 12], [3, 4]] as const) {
      expect((await saveDetails(event, { date: dateIn(start), end_date: dateIn(end) })).status).toBe(303);
      expect(await savedDetails(event)).toEqual({ name: "Lake trip", event_date: dateIn(start), end_date: dateIn(end) });
    }
  });

  it("count a clip as 10 photos", async () => {
    const event = await makeEvent();
    await fill(event, 10, 9000);
    expect((await saveDetails(event, { date: dateIn(6) })).status).toBe(303);
    await fill(event, 1);
    expect(await (await saveDetails(event, { date: dateIn(7) })).text()).toBe(FIXED);
  });

  it("are shown as fixed on the form, which says why", async () => {
    const event = await makeEvent(RANGE);
    const dateInputs = async () => [...(await page(`/host/events/${event.id}`, HOST)).matchAll(/<input type="date" name="(?:date|end_date)"[^>]*>/g)].map(([input]) => input.includes("readonly"));
    await fill(event, 100);
    expect(await dateInputs()).toEqual([false, false]);
    expect(await page(`/host/events/${event.id}`, HOST)).not.toContain(FIXED);
    await fill(event, 1);
    expect(await dateInputs()).toEqual([true, true]);
    expect(await page(`/host/events/${event.id}`, HOST)).toContain(FIXED);
  });
});
