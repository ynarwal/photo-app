import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { PHOTOS_FOR_A_BOOK } from "../src/features/photo-book/compose";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "map@example.com";
const HOST = "session=s-map";
const GUEST = "guest_name=Ann";
const HOUR_MS = 60 * 60 * 1000;
const SYDNEY = { latitude: "-33.856800", longitude: "151.215300" };
const NOTICE = "This event saves where your photos were taken, if your phone shares it.";
const PICKER_FLAG = 'data-saves-location="1"';

const FLAG_ON: Env = { ...env, FEATURE_FLAG_PHOTO_LOCATION: "on" };
const FLAG_OFF: [string, Env][] = [["missing", env], ["off", { ...env, FEATURE_FLAG_PHOTO_LOCATION: "off" }]];

let eventCount = 0;

async function call(path: string, init: RequestInit<IncomingRequestCfProperties>, withEnv = FLAG_ON) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, init), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function signInHost() {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("s-map"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + HOUR_MS).run();
}

async function makeEvent({ plan = "guests_50", photoMap = 1, justMe = 0 } = {}) {
  await signInHost();
  const token = (++eventCount).toString(16).padStart(32, "d");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, photo_map, just_me) VALUES (?, 'Trip', '2026-06-01', ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST_EMAIL, token, Date.now(), plan, photoMap, justMe)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

async function upload(token: string, fields: Record<string, string> = SYDNEY, cookie = GUEST, withEnv = FLAG_ON) {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", new TextEncoder().encode(crypto.randomUUID()))], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageBytes("image/jpeg", new TextEncoder().encode("t"))], "t.jpg", { type: "image/jpeg" }));
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  const response = await call(`/e/${token}/photos`, { method: "POST", body, headers: { cookie: `${cookie}; ${await signedGuestCookie(token, crypto.randomUUID())}` } }, withEnv);
  expect(response.status).toBe(201);
  const text = await response.text();
  expect(text).not.toContain("33.8568");
  return (JSON.parse(text) as { id: string }).id;
}

const stored = (id: string) => env.DB.prepare("SELECT latitude, longitude FROM photos WHERE id = ?").bind(id).first();
const read = async (path: string, cookie: string, withEnv = FLAG_ON) => (await call(path, { headers: { cookie } }, withEnv)).text();

function post(path: string, fields: Record<string, string> = {}, withEnv = FLAG_ON) {
  return call(path, { method: "POST", body: new URLSearchParams(fields), headers: { cookie: HOST }, redirect: "manual" }, withEnv);
}

describe("the setting", () => {
  const setting = (id: number) => env.DB.prepare("SELECT photo_map FROM events WHERE id = ?").bind(id).first<number>("photo_map");
  const rowValue = async (id: number) => /data-sheet="photo-map-sheet".*?<span class="value">(On|Off)</s.exec(await read(`/host/events/${id}/guest-page`, HOST))?.[1];

  it("is off for a new event", async () => {
    await signInHost();
    expect((await post("/host", { name: "New trip", date: "2026-06-01" })).status).toBe(303);
    const photoMap = await env.DB.prepare("SELECT photo_map FROM events WHERE host_email = ? AND name = 'New trip'").bind(HOST_EMAIL).first<number>("photo_map");
    expect(photoMap).toBe(0);
  });

  it("turns on and off on a paid event", async () => {
    const { id } = await makeEvent({ photoMap: 0 });
    expect(await rowValue(id)).toBe("Off");
    const on = await post(`/host/events/${id}/photo-map`, { photo_map: "1" });
    expect(on.status).toBe(303);
    expect(on.headers.get("location")).toBe(`/host/events/${id}`);
    expect(await setting(id)).toBe(1);
    expect(await rowValue(id)).toBe("On");
    expect((await post(`/host/events/${id}/photo-map`)).status).toBe(303);
    expect(await setting(id)).toBe(0);
    expect(await rowValue(id)).toBe("Off");
  });

  it("can't be turned on, and isn't shown, on a free event, but can be turned off", async () => {
    const { id } = await makeEvent({ plan: "free", photoMap: 0 });
    const refused = await post(`/host/events/${id}/photo-map`, { photo_map: "1" });
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("saving photo locations");
    expect(await setting(id)).toBe(0);
    expect(await rowValue(id)).toBeUndefined();

    const leftOn = await makeEvent({ plan: "free" });
    expect((await post(`/host/events/${leftOn.id}/photo-map`)).status).toBe(303);
    expect(await setting(leftOn.id)).toBe(0);
  });
});

describe("the count on the host page", () => {
  const COUNT = /[\d,]+ of [\d,]+ photos? (?:has|have) a location\./;
  const addPhotos = (eventId: number, located: number, total: number) =>
    env.DB.batch(
      Array.from({ length: total }, (_, i) =>
        env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, latitude, longitude) VALUES (?, ?, 'Ann', 'image/jpeg', 1, ?, ?, ?)").bind(crypto.randomUUID(), eventId, i % 2, i < located ? 1.5 : null, i < located ? 2.5 : null),
      ),
    );

  it.each([
    [0, 1, "0 of 1 photo has a location."],
    [1, 1, "1 of 1 photo has a location."],
    [1, 3, "1 of 3 photos has a location."],
    [2, 3, "2 of 3 photos have a location."],
    [0, 3, "0 of 3 photos have a location."],
  ])("with %i of %i photos located, says so", async (located, total, line) => {
    const { id } = await makeEvent();
    await addPhotos(id, located, total);
    expect(COUNT.exec(await read(`/host/events/${id}`, HOST))?.[0]).toBe(line);
  });

  it("says there are no photos yet, counts only this event, and shows nothing while off", async () => {
    const { id } = await makeEvent();
    const other = await makeEvent({ photoMap: 0 });
    await addPhotos(other.id, 1, 2);
    const page = await read(`/host/events/${id}`, HOST);
    expect(page).toContain('<p class="note">No photos yet.</p>');
    expect(page).not.toMatch(COUNT);
    expect(await read(`/host/events/${other.id}`, HOST)).not.toMatch(COUNT);
  });
});

describe("what guests see", () => {
  const asksForLocation = async (token: string, cookie = GUEST) => {
    const page = await read(`/e/${token}`, cookie);
    const hasNotice = page.includes(NOTICE);
    expect(page.includes(PICKER_FLAG)).toBe(hasNotice);
    return hasNotice;
  };

  it("has the notice above the photos, and tells the uploader, only while the event saves locations", async () => {
    const { token } = await makeEvent();
    expect(await asksForLocation(token)).toBe(true);
    const page = await read(`/e/${token}`, GUEST);
    expect(page.indexOf(NOTICE)).toBeLessThan(page.indexOf('id="toolbar"'));
    expect(await asksForLocation((await makeEvent({ photoMap: 0 })).token)).toBe(false);
    expect(await asksForLocation((await makeEvent({ plan: "free" })).token)).toBe(false);
  });

  it("shows it only to the host on a Just me event, where nobody else adds photos", async () => {
    const { token } = await makeEvent({ justMe: 1 });
    expect(await asksForLocation(token)).toBe(false);
    expect(await asksForLocation(token, HOST)).toBe(true);
  });
});

describe("uploading a photo with a location", () => {
  const NOWHERE = { latitude: null, longitude: null };

  it("stores it while the event saves locations", async () => {
    const { token } = await makeEvent();
    expect(await stored(await upload(token))).toEqual({ latitude: -33.8568, longitude: 151.2153 });
  });

  it("drops it when the setting is off or the event is free", async () => {
    expect(await stored(await upload((await makeEvent({ photoMap: 0 })).token))).toEqual(NOWHERE);
    expect(await stored(await upload((await makeEvent({ plan: "free" })).token))).toEqual(NOWHERE);
  });

  it.each<[string, Record<string, string>]>([
    ["no location", {}],
    ["only a latitude", { latitude: "-33.8568" }],
    ["only a longitude", { longitude: "151.2153" }],
    ["a latitude out of range", { latitude: "91", longitude: "10" }],
    ["text", { latitude: "here", longitude: "there" }],
  ])("still takes the photo, with no location, when it sends %s", async (_, fields) => {
    expect(await stored(await upload((await makeEvent()).token, fields))).toEqual(NOWHERE);
  });

  it("never shows the location to guests", async () => {
    const { token } = await makeEvent();
    const id = await upload(token);
    for (let i = 1; i < PHOTOS_FOR_A_BOOK; i++) await upload(token);
    const paths = [`/e/${token}`, `/e/${token}?fragment=1`, `/e/${token}?fragment=1&ids=${id}`, `/e/${token}/slideshow/photos`, `/e/${token}/album`];
    for (const path of paths) {
      const page = await read(path, GUEST);
      expect(page, path).toContain(id);
      expect(page, path).not.toMatch(/33\.8568|151\.2153/);
    }
  });
});

describe.each(FLAG_OFF)("while FEATURE_FLAG_PHOTO_LOCATION is %s", (_, flagOff) => {
  const setting = (id: number) => env.DB.prepare("SELECT photo_map FROM events WHERE id = ?").bind(id).first<number>("photo_map");

  it("hides the setting from the host, and only lets it be turned off", async () => {
    const { id } = await makeEvent({ photoMap: 0 });
    expect(await read(`/host/events/${id}/guest-page`, HOST, flagOff)).not.toContain("photo-map-sheet");
    expect((await post(`/host/events/${id}/photo-map`, { photo_map: "1" }, flagOff)).status).toBe(404);
    expect(await setting(id)).toBe(0);

    const leftOn = await makeEvent();
    expect((await post(`/host/events/${leftOn.id}/photo-map`, {}, flagOff)).status).toBe(303);
    expect(await setting(leftOn.id)).toBe(0);
  });

  it("asks guests for nothing and saves no location, even on an event that had it on", async () => {
    const { token } = await makeEvent();
    const page = await read(`/e/${token}`, GUEST, flagOff);
    expect(page).toContain('id="pick"');
    expect(page).not.toContain(NOTICE);
    expect(page).not.toContain(PICKER_FLAG);
    expect(await stored(await upload(token, SYDNEY, GUEST, flagOff))).toEqual({ latitude: null, longitude: null });
  });
});
