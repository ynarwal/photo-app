import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";
import { plans } from "../src/features/plans";
import { questions } from "../src/pages/landing-copy";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "photo-limit@example.com";
const GUEST_ID = "11111111-1111-1111-1111-111111111111";
const DIRECT_ENV: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FREE_FULL = "This event is full, with 2,000 photos. The host can upgrade it or delete photos to make room.";

let token = "";
let eventId = 0;
let size = 10;
let sent: ReturnType<typeof vi.spyOn<typeof globalThis, "fetch">>;

beforeEach(() => {
  sent = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
});
afterEach(() => vi.restoreAllMocks());

async function addEvent(plan: string, photos: number) {
  token = crypto.randomUUID().replaceAll("-", "");
  zoeIdCookie = await signedGuestCookie(token, GUEST_ID);
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(HOST_EMAIL, token, Date.now(), plan)
    .first<{ id: number }>();
  eventId = row!.id;
  await addPhotos(photos);
}

async function addPhotos(photos: number) {
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  ).bind(photos, eventId).run();
}

function addClip() {
  return env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, duration_ms) VALUES (?, ?, 'Old', 'video/mp4', 1, 12000)").bind(crypto.randomUUID(), eventId).run();
}

async function send(path: string, body: FormData | null, cookie: string, workerEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method: "POST", body, headers: { cookie } }), workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

let zoeIdCookie = "";
const guestCookie = () => `guest_name=Zoe; ${zoeIdCookie}`;

function upload(bytes = imageOfSize("image/jpeg", ++size), cookie = guestCookie()) {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return send("/photos", body, cookie);
}

function startDirect() {
  const body = new FormData();
  for (const [name, value] of Object.entries({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" })) body.append(name, value);
  return send("/photos/direct", body, guestCookie(), DIRECT_ENV);
}

async function hostCookie() {
  const session = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, HOST_EMAIL, Date.now() + 3600_000).run();
  return `${guestCookie()}; session=${session}`;
}

const setPlan = (plan: string) => env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, eventId).run();
const countRows = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const roomEmails = () =>
  sent.mock.calls
    .map((call): { subject: string; text: string } => JSON.parse(String((call[1] as RequestInit).body)))
    .filter((mail) => mail.subject === "Running out of room for photos: Party");

describe("how many photos an event can hold", () => {
  it.each([
    ["free", 2_000, "2,000", "upgrade it or delete photos"],
    ["guests_25", 2_500, "2,500", "upgrade it or delete photos"],
    ["guests_50", 5_000, "5,000", "upgrade it or delete photos"],
    ["guests_100", 10_000, "10,000", "upgrade it or delete photos"],
    ["guests_250", 25_000, "25,000", "upgrade it or delete photos"],
    ["guests_500", 50_000, "50,000", "delete photos"],
  ])("takes the last photo that fits on %s and turns the next one away", async (plan, limit, shown, ways) => {
    await addEvent(plan, limit - 1);
    expect((await upload()).status).toBe(201);
    const refused = await upload();
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(`This event is full, with ${shown} photos. The host can ${ways} to make room.`);
    expect(await countRows("photos")).toBe(limit);
  });

  it("never fills an event made before pricing", async () => {
    await addEvent("before_pricing", 2_000);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(0);
  });

  it("turns the host's photos away too, and doesn't count a guest it turned away", async () => {
    await addEvent("free", 2_000);
    expect((await upload(undefined, await hostCookie())).status).toBe(403);
    expect((await upload()).status).toBe(403);
    expect(await countRows("event_guests")).toBe(0);
  });

  it("still takes a photo the event already has", async () => {
    await addEvent("free", 1_999);
    const bytes = imageBytes("image/jpeg", [9, 9, 9]);
    expect((await upload(bytes)).status).toBe(201);
    expect((await upload(bytes)).status).toBe(201);
    expect(await countRows("photos")).toBe(2_000);
  });

  it("has room again after an upgrade or a deleted photo", async () => {
    await addEvent("free", 2_000);
    await env.DB.prepare("DELETE FROM photos WHERE id = (SELECT id FROM photos WHERE event_id = ? LIMIT 1)").bind(eventId).run();
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(403);
    await setPlan("guests_25");
    expect((await upload()).status).toBe(201);
  });

  it("counts photos on their way straight to storage, and lets one that started finish", async () => {
    await addEvent("free", 1_999);
    const started = await startDirect();
    expect(started.status).toBe(201);
    const { id } = (await started.json()) as { id: string };
    const refused = await startDirect();
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(FREE_FULL);
    for (const [kind, type] of [["original", "image/png"], ["thumb", "image/jpeg"], ["display", "image/jpeg"]] as const) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, imageBytes(type));
    expect((await send(`/photos/direct/${id}`, null, guestCookie(), DIRECT_ENV)).status).toBe(201);
    expect(await countRows("photos")).toBe(2_000);
  });

  it("forgets a direct upload that never finished within the hour", async () => {
    await addEvent("free", 1_999);
    expect((await startDirect()).status).toBe(201);
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE event_id = ?").bind(Date.now() - 61 * 60_000, eventId).run();
    expect((await upload()).status).toBe(201);
  });
});

it("tells the host the event is full when clips took the last of the room", async () => {
  await addEvent("guests_25", 2489);
  const cookie = await hostCookie();
  const hostPage = async () => (await exports.default.fetch(new Request(`https://example.com/host/events/${eventId}`, { headers: { cookie } }))).text();
  await addClip();
  expect(await hostPage()).not.toContain('id="photos-full"');
  await addPhotos(1);
  expect(await hostPage()).toContain('id="photos-full"');
});

describe("the email about running out of room", () => {
  it("goes to the host once per plan, at 80% of the limit", async () => {
    await addEvent("free", 1_598);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(0);
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain('"Party" has reached 1,600 photos, and your plan holds 2,000.');
    expect(roomEmails()[0]!.text).toContain(`/host/events/${eventId}/upgrade`);

    await setPlan("guests_25");
    await addPhotos(400);
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(2);
    expect(roomEmails()[1]!.text).toContain("your plan holds 2,500");
  });

  it("counts a clip as ten photos", async () => {
    await addEvent("guests_25", 1989);
    await addClip();
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
  });

  it("offers no upgrade on the biggest plan", async () => {
    await addEvent("guests_500", 40_000);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain("You’re on the biggest plan");
    expect(roomEmails()[0]!.text).not.toContain("/upgrade");
  });

  it("keeps the photo when the email fails, and tries again with the next one", async () => {
    await addEvent("free", 1_600);
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent.mockImplementation(async () => new Response("no", { status: 500 }));
    expect((await upload()).status).toBe(201);
    sent.mockClear();
    sent.mockImplementation(async () => new Response("{}"));
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
  });

  async function failFirstSend() {
    await addEvent("free", 1_700);
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent.mockImplementation(async () => new Response("no", { status: 500 }));
    expect((await upload()).status).toBe(201);
    sent.mockClear();
    sent.mockImplementation(async () => new Response("{}"));
  }

  it("goes from the five-minute job when the first send failed and no more photos arrive, exactly once", async () => {
    await failFirstSend();
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain("your plan holds 2,000");
    await plans.everyFiveMinutes!(env);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
  });

  it("keeps trying from the five-minute job while the send keeps failing", async () => {
    await failFirstSend();
    sent.mockImplementationOnce(async () => new Response("no", { status: 500 }));
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(2);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(2);
  });

  it("isn't sent twice when a photo arrives before the five-minute job", async () => {
    await failFirstSend();
    expect((await upload()).status).toBe(201);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
  });

  it("isn't sent about the old plan when the event moved to a bigger one before the five-minute job", async () => {
    await failFirstSend();
    await setPlan("guests_25");
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(0);
  });
});

it("says how many photos an event holds in the questions on the landing page", () => {
  const answer = questions("usd").find(([question]) => question === "Is there a limit on uploads?")?.[1];
  expect(answer).toBe(
    "Each photo can be up to 25 MB, and each video up to 100 MB and 30 seconds. An event holds up to 2,000 photos if it’s free or 2,500 to 50,000 if it’s paid, depending on its plan, and one guest can add up to 500 photos an hour, with a video counting as 10.",
  );
});
